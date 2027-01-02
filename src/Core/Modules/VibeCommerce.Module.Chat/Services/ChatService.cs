using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Npgsql;
using VibeCommerce.Infrastructure;
using VibeCommerce.Infrastructure.Json;
using VibeCommerce.Module.Chat.Models;
using VibeCommerce.Module.Chat.Realtime;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Core.Services;

namespace VibeCommerce.Module.Chat.Services;

/// <summary>
/// Reads what a product or order card shows. Implemented where shoppers are (Chat.FrontStore); a host without one takes
/// text only.
/// </summary>
public interface IChatCardSource
{
    ChatMessageType Type { get; }

    /// <summary>Null when <paramref name="customer"/> may not show this one.</summary>
    Task<ChatCard> Get(ChatParty customer, long referenceId);
}

/// <summary>
/// What both sides do in a conversation. The same code serves the HTTP API and the hubs; the caller is named by account id,
/// never taken from an ambient request, and what they may do is read from the database on every call. Failures are
/// <see cref="ChatErrors"/>.
/// </summary>
public interface IChatService
{
    /// <summary>Starts a conversation with its first message, once per <see cref="StartConversationInput.ClientRequestId"/>.</summary>
    Task<Result<StartedConversation>> Start(long customerId, StartConversationInput input);

    /// <summary>What can be refused before there is a customer to write it for; null = go on.</summary>
    string CheckStart(StartConversationInput input, string ip);

    Task<Result<ChatMessageVm>> Send(long userId, ParticipantKind kind, long conversationId, SendMessageInput input);

    Task<Result<ChatReadVm>> MarkRead(long userId, ParticipantKind kind, long conversationId, long throughSeq);

    /// <summary>Tells the other side, without storing anything. More often than once a second is quietly dropped.</summary>
    Task<Result> SetTyping(long userId, ParticipantKind kind, long conversationId, bool isTyping);

    /// <summary>The newest page, or the one right before / after a message number.</summary>
    Task<Result<ChatMessagePage>> GetMessages(long userId, ParticipantKind kind, long conversationId, long? beforeSeq, long? afterSeq, int? limit);

    /// <summary>Whether the user may follow the conversation, and where it stands.</summary>
    Task<Result<ChatJoinVm>> Join(long userId, ParticipantKind kind, long conversationId);
}

public class ChatService(VibeDbContext dbContext, IChatAccess access, IConfiguration configuration, ChatRateLimiter limiter,
    IMediaService mediaService, IStaffNotifier staffNotifier, IEnumerable<IChatCardSource> cards) : IChatService
{
    public const int DefaultPageSize = 30;
    public const int MaxPageSize = 100;

    private readonly VibeDbContext _dbContext = dbContext;
    private readonly IChatAccess _access = access;
    private readonly IConfiguration _configuration = configuration;
    private readonly ChatRateLimiter _limiter = limiter;
    private readonly IMediaService _mediaService = mediaService;
    private readonly IStaffNotifier _staffNotifier = staffNotifier;
    private readonly IEnumerable<IChatCardSource> _cards = cards;

    private ChatSettings Settings => ChatSettings.Read(_configuration);

    public string CheckStart(StartConversationInput input, string ip)
    {
        var settings = Settings;
        if (!settings.Enabled)
        {
            return ChatErrors.Disabled;
        }

        if (input == null || input.ClientRequestId == Guid.Empty)
        {
            return ChatErrors.InvalidRequest;
        }

        return Check(input.FirstMessage) ?? (_limiter.NewConversation(ip, settings.NewConversationsPerMinute) ? null : ChatErrors.RateLimited);
    }

    public async Task<Result<StartedConversation>> Start(long customerId, StartConversationInput input)
    {
        if (!Settings.Enabled)
        {
            return Result.Fail<StartedConversation>(ChatErrors.Disabled);
        }

        if (input == null || input.ClientRequestId == Guid.Empty)
        {
            return Result.Fail<StartedConversation>(ChatErrors.InvalidRequest);
        }

        if (Check(input.FirstMessage) is { } error)
        {
            return Result.Fail<StartedConversation>(error);
        }

        if (await _access.GetCustomer(customerId) is not { } customer)
        {
            return Result.Fail<StartedConversation>(ChatErrors.Forbidden);
        }

        var hash = Hash(input.FirstMessage);
        if (await FindStarted(customer, input.ClientRequestId, hash) is { } existing)
        {
            return existing;
        }

        var card = await GetCard(customer, input.FirstMessage);
        if (!card.Success)
        {
            return Result.Fail<StartedConversation>(card.Error);
        }

        try
        {
            await using var transaction = await _dbContext.Database.BeginTransactionAsync();
            var now = DateTimeOffset.UtcNow;
            var conversation = new Conversation
            {
                CustomerId = customer.UserId,
                ClientRequestId = input.ClientRequestId,
                RequestHash = hash,
                LastSeq = 1,
                LastMessageOn = now,
                CreatedOn = now,
                LatestUpdatedOn = now
            };
            conversation.Participants.Add(new ConversationParticipant { UserId = customer.UserId, Kind = ParticipantKind.Customer, JoinedOn = now });
            _dbContext.Add(conversation);
            var message = NewMessage(conversation, customer, input.FirstMessage, card.Value, now);
            _dbContext.Add(message);
            await _dbContext.SaveChangesAsync();

            // Nothing about the customer: whoever sees the bell may only see that somebody waits.
            await _staffNotifier.Notify(StaffNotificationKinds.NewConversation, conversation.Id, new { });
            await ChatSignals.Send(_dbContext, ChatSignal.ForMessage(conversation));
            await transaction.CommitAsync();
            return Result.Ok(new StartedConversation(conversation.Id, new MessageRow(message, customer.Name).For(customer.UserId, _mediaService), true));
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            // The same request at the same moment: the other one won.
            _dbContext.ChangeTracker.Clear();
            if (await FindStarted(customer, input.ClientRequestId, hash) is { } winner)
            {
                return winner;
            }

            throw;
        }
    }

    public async Task<Result<ChatMessageVm>> Send(long userId, ParticipantKind kind, long conversationId, SendMessageInput input)
    {
        var settings = Settings;
        if (!settings.Enabled)
        {
            return Result.Fail<ChatMessageVm>(ChatErrors.Disabled);
        }

        if (Check(input) is { } error)
        {
            return Result.Fail<ChatMessageVm>(error);
        }

        if (!_limiter.Message(userId, settings.MessagesPerMinute))
        {
            return Result.Fail<ChatMessageVm>(ChatErrors.RateLimited);
        }

        await using var transaction = await _dbContext.Database.BeginTransactionAsync();
        var conversation = await ConversationFlow.Lock(_dbContext, conversationId);
        var sender = conversation == null ? null : await _access.Get(userId, kind);
        if (sender == null || !sender.CanRead(conversation))
        {
            return Result.Fail<ChatMessageVm>(ChatErrors.NotFound);
        }

        if (!sender.CanWrite(conversation))
        {
            return Result.Fail<ChatMessageVm>(ChatErrors.Forbidden);
        }

        // Sent before, and only the answer got lost: the same answer again, whatever happened since.
        var sent = await _dbContext.Set<ConversationMessage>().AsNoTracking()
            .FirstOrDefaultAsync(x => x.ConversationId == conversationId && x.SenderId == userId && x.ClientMessageId == input.ClientMessageId);
        if (sent != null)
        {
            return Result.Ok(new MessageRow(sent, sender.Name).For(userId, _mediaService));
        }

        if (conversation.Status == ConversationStatus.Closed)
        {
            return Result.Fail<ChatMessageVm>(ChatErrors.Closed);
        }

        var card = await GetCard(sender, input);
        if (!card.Success)
        {
            return Result.Fail<ChatMessageVm>(card.Error);
        }

        var now = DateTimeOffset.UtcNow;
        var version = conversation.Version;
        var previousAgent = conversation.AssignedAgentId;
        conversation.LastSeq++;
        conversation.LastMessageOn = now;
        conversation.LatestUpdatedOn = now;
        if (kind == ParticipantKind.Agent)
        {
            conversation.FirstResponseOn ??= now;
        }

        if (conversation.Status == ConversationStatus.Pending)
        {
            ConversationFlow.SetStatus(conversation, ConversationStatus.Active);
        }
        else if (conversation.Status == ConversationStatus.Resolved && kind == ParticipantKind.Customer)
        {
            await Reopen(conversation);
        }

        var message = NewMessage(conversation, sender, input, card.Value, now);
        _dbContext.Add(message);
        await _dbContext.SaveChangesAsync();
        if (conversation.Version != version)
        {
            await ChatSignals.Send(_dbContext, ChatSignal.ForConversation(conversation, previousAgent));
        }

        await ChatSignals.Send(_dbContext, ChatSignal.ForMessage(conversation));
        await transaction.CommitAsync();
        return Result.Ok(new MessageRow(message, sender.Name).For(userId, _mediaService));
    }

    public async Task<Result<ChatReadVm>> MarkRead(long userId, ParticipantKind kind, long conversationId, long throughSeq)
    {
        var found = await Find(userId, kind, conversationId);
        if (!found.Success)
        {
            return Result.Fail<ChatReadVm>(found.Error);
        }

        var (user, conversation) = found.Value;
        if (!user.CanWrite(conversation))
        {
            return Result.Fail<ChatReadVm>(ChatErrors.Forbidden);
        }

        if (throughSeq < 0 || throughSeq > conversation.LastSeq)
        {
            return Result.Fail<ChatReadVm>(ChatErrors.InvalidRequest);
        }

        var mine = _dbContext.Set<ConversationParticipant>().Where(x => x.ConversationId == conversationId && x.UserId == userId);
        await using var transaction = await _dbContext.Database.BeginTransactionAsync();
        // An older tab may report less than was read elsewhere: only upwards.
        if (await mine.Where(x => x.LastReadSeq < throughSeq).ExecuteUpdateAsync(s => s.SetProperty(x => x.LastReadSeq, throughSeq)) > 0)
        {
            await ChatSignals.Send(_dbContext, ChatSignal.ForRead(conversationId, kind, throughSeq));
        }

        var lastRead = await mine.Select(x => x.LastReadSeq).FirstOrDefaultAsync();
        await transaction.CommitAsync();
        return Result.Ok(new ChatReadVm(lastRead));
    }

    public async Task<Result> SetTyping(long userId, ParticipantKind kind, long conversationId, bool isTyping)
    {
        if (!_limiter.Typing(userId, conversationId, isTyping))
        {
            return Result.Ok();
        }

        var found = await Find(userId, kind, conversationId);
        if (!found.Success)
        {
            return found;
        }

        var (user, conversation) = found.Value;
        if (!user.CanWrite(conversation))
        {
            return Result.Fail(ChatErrors.Forbidden);
        }

        if (conversation.Status == ConversationStatus.Closed)
        {
            return Result.Fail(ChatErrors.Closed);
        }

        await ChatSignals.Send(_dbContext, ChatSignal.ForTyping(conversationId, kind, isTyping));
        return Result.Ok();
    }

    public async Task<Result<ChatMessagePage>> GetMessages(long userId, ParticipantKind kind, long conversationId, long? beforeSeq, long? afterSeq, int? limit)
    {
        var found = await Find(userId, kind, conversationId);
        if (!found.Success)
        {
            return Result.Fail<ChatMessagePage>(found.Error);
        }

        if ((beforeSeq != null && afterSeq != null) || beforeSeq < 0 || afterSeq < 0 || limit <= 0)
        {
            return Result.Fail<ChatMessagePage>(ChatErrors.InvalidRequest);
        }

        var size = Math.Min(limit ?? DefaultPageSize, MaxPageSize);
        var messages = _dbContext.Set<ConversationMessage>().AsNoTracking().Where(x => x.ConversationId == conversationId);
        messages = afterSeq != null
            ? messages.Where(x => x.Seq > afterSeq).OrderBy(x => x.Seq)
            : messages.Where(x => beforeSeq == null || x.Seq < beforeSeq).OrderByDescending(x => x.Seq);
        var rows = await messages.Take(size + 1).WithSender().ToListAsync();
        var page = rows.Take(size).OrderBy(x => x.Message.Seq).Select(x => x.For(userId, _mediaService)).ToList();
        // A message may have arrived after the conversation was read.
        var lastSeq = Math.Max(found.Value.Conversation.LastSeq, page.Count > 0 ? page[^1].Seq : 0);
        return Result.Ok(new ChatMessagePage(page, rows.Count > size, lastSeq));
    }

    public async Task<Result<ChatJoinVm>> Join(long userId, ParticipantKind kind, long conversationId)
    {
        var found = await Find(userId, kind, conversationId);
        return found.Success
            ? Result.Ok(new ChatJoinVm(found.Value.Conversation.LastSeq, found.Value.Conversation.Version))
            : Result.Fail<ChatJoinVm>(found.Error);
    }

    /// <summary>The user and a conversation they may read. Without the lock: for reading, and for what is checked again while writing.</summary>
    private async Task<Result<(ChatParty User, Conversation Conversation)>> Find(long userId, ParticipantKind kind, long conversationId)
    {
        if (!Settings.Enabled)
        {
            return Result.Fail<(ChatParty, Conversation)>(ChatErrors.Disabled);
        }

        var user = await _access.Get(userId, kind);
        var conversation = user == null ? null : await _dbContext.Set<Conversation>().AsNoTracking().FirstOrDefaultAsync(x => x.Id == conversationId);
        return conversation != null && user.CanRead(conversation) ? Result.Ok((user, conversation)) : Result.Fail<(ChatParty, Conversation)>(ChatErrors.NotFound);
    }

    /// <summary>The customer writes again: to the same staff member if they can still answer, else back to the queue.</summary>
    private async Task Reopen(Conversation conversation)
    {
        if (conversation.AssignedAgentId is { } agentId && await _access.Agents().AnyAsync(x => x.Id == agentId))
        {
            ConversationFlow.SetStatus(conversation, ConversationStatus.Active);
            return;
        }

        if (conversation.AssignedAgentId != null)
        {
            await ConversationFlow.Assign(_dbContext, conversation, null, null, null);
        }

        ConversationFlow.SetStatus(conversation, ConversationStatus.Waiting);
    }

    private async Task<Result<StartedConversation>> FindStarted(ChatParty customer, Guid clientRequestId, string hash)
    {
        var found = await _dbContext.Set<Conversation>().AsNoTracking()
            .FirstOrDefaultAsync(x => x.CustomerId == customer.UserId && x.ClientRequestId == clientRequestId);
        if (found == null)
        {
            return null;
        }

        if (found.RequestHash != hash)
        {
            return Result.Fail<StartedConversation>(ChatErrors.IdempotencyConflict);
        }

        if (!customer.CanRead(found))
        {
            return Result.Fail<StartedConversation>(ChatErrors.NotFound);
        }

        var first = await _dbContext.Set<ConversationMessage>().AsNoTracking().Where(x => x.ConversationId == found.Id && x.Seq == 1).WithSender().SingleAsync();
        return Result.Ok(new StartedConversation(found.Id, first.For(customer.UserId, _mediaService), false));
    }

    /// <summary>The card of a message, or nothing for plain text.</summary>
    private async Task<Result<ChatCard>> GetCard(ChatParty sender, SendMessageInput input)
    {
        if (input.Type == ChatMessageType.Text)
        {
            return Result.Ok<ChatCard>(null);
        }

        var source = sender.Kind == ParticipantKind.Customer ? _cards.FirstOrDefault(x => x.Type == input.Type) : null;
        return source != null && await source.Get(sender, input.ReferenceId.Value) is { } card ? Result.Ok(card) : Result.Fail<ChatCard>(ChatErrors.CardUnavailable);
    }

    private static string Check(SendMessageInput input)
    {
        if (input == null || input.ClientMessageId == Guid.Empty || !Enum.IsDefined(input.Type) || (input.Type == ChatMessageType.Text) != (input.ReferenceId == null))
        {
            return ChatErrors.InvalidRequest;
        }

        var text = Clean(input.Text);
        return text.Length is 0 or > SendMessageInput.MaxLength ? ChatErrors.InvalidMessage : null;
    }

    /// <summary>PostgreSQL text cannot hold U+0000.</summary>
    private static string Clean(string text) => (text ?? "").Replace("\0", "").Trim();

    private static ConversationMessage NewMessage(Conversation conversation, ChatParty sender, SendMessageInput input, ChatCard card, DateTimeOffset now) => new()
    {
        Conversation = conversation,
        ConversationId = conversation.Id,
        Seq = conversation.LastSeq,
        SenderId = sender.UserId,
        SenderKind = sender.Kind,
        ClientMessageId = input.ClientMessageId,
        Type = input.Type,
        Text = Clean(input.Text),
        Context = card == null ? null : VibeJson.Serialize(card),
        CreatedOn = now
    };

    private static string Hash(SendMessageInput message) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(
        VibeJson.Serialize(new { message.ClientMessageId, message.Type, message.ReferenceId, Text = Clean(message.Text) }))));
}
