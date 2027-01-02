using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Cryptography;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using VibeCommerce.Infrastructure;
using VibeCommerce.Module.Chat.Models;
using VibeCommerce.Module.Chat.Services;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Core.Models;

namespace VibeCommerce.Module.Chat.FrontStore.Services;

/// <param name="Viewer">Changes when somebody else uses this browser (signed in or out): what was loaded before is not theirs.</param>
/// <param name="HasOpen">A conversation is going on, so the page keeps a live connection.</param>
/// <param name="CanAttachOrders">Signed in: questions may name one of their orders.</param>
public sealed record CustomerChatSummary(string Viewer, int UnreadCount, bool HasOpen, bool CanAttachOrders);

/// <param name="AgentName">Who answers; null while nobody has taken it.</param>
/// <param name="PeerReadSeq">How far the store has read.</param>
/// <param name="Preview">First words of the newest message.</param>
public sealed record CustomerConversation(long Id, ConversationStatus Status, long Version, DateTimeOffset CreatedOn, DateTimeOffset LastMessageOn, string AgentName,
    long LastSeq, long LastReadSeq, long PeerReadSeq, int UnreadCount, string Preview);

/// <param name="NextCursor">Pass it back for the next page; null = the end.</param>
public sealed record CustomerConversationList(IList<CustomerConversation> Items, string NextCursor);

public sealed record CustomerConversationStarted(CustomerConversation Conversation, ChatMessageVm Message);

/// <summary>
/// The shopper's side of live chat for the storefronts: their own conversations. Writing and reading messages is
/// <see cref="IChatService"/>. The shopper (an account or a guest) is always named by id; failures are <see cref="ChatErrors"/>.
/// </summary>
public interface ICustomerChatService
{
    bool IsEnabled { get; }

    /// <param name="customerId">Null = somebody who has no account, not even a guest's.</param>
    Task<Result<CustomerChatSummary>> GetSummary(long? customerId);

    Task<Result<CustomerConversationList>> GetList(long customerId, string cursor, int? limit);

    Task<Result<CustomerConversation>> Get(long customerId, long id);

    /// <summary>The conversation with its first message, and whether it is new.</summary>
    Task<Result<(CustomerConversationStarted Started, bool IsNew)>> Start(long customerId, StartConversationInput input);
}

public class CustomerChatService(VibeDbContext dbContext, IChatAccess access, IChatService chatService, IConfiguration configuration) : ICustomerChatService
{
    private const int DefaultPageSize = 20;
    private const int MaxPageSize = 100;

    private readonly VibeDbContext _dbContext = dbContext;
    private readonly IChatAccess _access = access;
    private readonly IChatService _chatService = chatService;
    private readonly IConfiguration _configuration = configuration;

    public bool IsEnabled => ChatSettings.Read(_configuration).Enabled;

    public async Task<Result<CustomerChatSummary>> GetSummary(long? customerId)
    {
        if (!IsEnabled)
        {
            return Result.Fail<CustomerChatSummary>(ChatErrors.Disabled);
        }

        if (customerId is not { } id || await _access.GetCustomer(id) is not { } me)
        {
            return Result.Ok(new CustomerChatSummary("", 0, false, false));
        }

        var rows = await Rows(Mine(me).Where(x => x.Status != ConversationStatus.Closed), me.UserId).Select(x => new { x.Status, x.Unread }).ToListAsync();
        var guid = await _dbContext.Set<User>().Where(x => x.Id == me.UserId).Select(x => x.UserGuid).FirstAsync();
        // Not the id itself: for a guest it is what identifies them.
        var viewer = Convert.ToHexStringLower(SHA256.HashData(guid.ToByteArray()))[..16];
        return Result.Ok(new CustomerChatSummary(viewer, rows.Sum(x => x.Unread), rows.Exists(x => ConversationFlow.IsOpen(x.Status)), !me.IsGuest));
    }

    public async Task<Result<CustomerConversationList>> GetList(long customerId, string cursor, int? limit)
    {
        var found = await FindCustomer(customerId);
        if (!found.Success)
        {
            return Result.Fail<CustomerConversationList>(found.Error);
        }

        if (limit <= 0 || !ChatMapping.TryReadCursor(cursor, out var position))
        {
            return Result.Fail<CustomerConversationList>(ChatErrors.InvalidRequest);
        }

        var size = Math.Min(limit ?? DefaultPageSize, MaxPageSize);
        var rows = await Rows(Mine(found.Value).After(position).Take(size + 1), customerId).ToListAsync();
        var items = rows.Take(size).Select(Describe).ToList();
        return Result.Ok(new CustomerConversationList(items, rows.Count > size ? ChatMapping.Cursor(items[^1].LastMessageOn, items[^1].Id) : null));
    }

    public async Task<Result<CustomerConversation>> Get(long customerId, long id)
    {
        var found = await FindCustomer(customerId);
        if (!found.Success)
        {
            return Result.Fail<CustomerConversation>(found.Error);
        }

        return await Rows(Mine(found.Value).Where(x => x.Id == id), customerId).FirstOrDefaultAsync() is { } row
            ? Result.Ok(Describe(row))
            : Result.Fail<CustomerConversation>(ChatErrors.NotFound);
    }

    public async Task<Result<(CustomerConversationStarted Started, bool IsNew)>> Start(long customerId, StartConversationInput input)
    {
        var started = await _chatService.Start(customerId, input);
        if (!started.Success)
        {
            return Result.Fail<(CustomerConversationStarted, bool)>(started.Error);
        }

        var conversation = await Get(customerId, started.Value.ConversationId);
        return conversation.Success
            ? Result.Ok((new CustomerConversationStarted(conversation.Value, started.Value.Message), started.Value.IsNew))
            : Result.Fail<(CustomerConversationStarted, bool)>(conversation.Error);
    }

    private async Task<Result<ChatParty>> FindCustomer(long customerId)
    {
        if (!IsEnabled)
        {
            return Result.Fail<ChatParty>(ChatErrors.Disabled);
        }

        return await _access.GetCustomer(customerId) is { } me ? Result.Ok(me) : Result.Fail<ChatParty>(ChatErrors.NotFound);
    }

    /// <summary>The same rule as <see cref="ChatParty.CanRead"/>, for lists.</summary>
    private IQueryable<Conversation> Mine(ChatParty me) => _dbContext.Set<Conversation>().AsNoTracking()
        .Where(x => x.CustomerId == me.UserId && (me.HistoryFrom == null || x.LastMessageOn >= me.HistoryFrom));

    private sealed class Row
    {
        public long Id { get; init; }
        public ConversationStatus Status { get; init; }
        public long Version { get; init; }
        public DateTimeOffset CreatedOn { get; init; }
        public DateTimeOffset LastMessageOn { get; init; }
        public string AgentName { get; init; }
        public long LastSeq { get; init; }
        public long Read { get; init; }
        public long PeerRead { get; init; }
        public int Unread { get; init; }
        public string LastText { get; init; }
    }

    private IQueryable<Row> Rows(IQueryable<Conversation> conversations, long me) => conversations.Select(x => new Row
    {
        Id = x.Id,
        Status = x.Status,
        Version = x.Version,
        CreatedOn = x.CreatedOn,
        LastMessageOn = x.LastMessageOn,
        AgentName = x.AssignedAgent.FullName,
        LastSeq = x.LastSeq,
        Read = x.Participants.Where(p => p.UserId == me).Select(p => p.LastReadSeq).FirstOrDefault(),
        // Whoever of the staff read furthest, also after it was handed over.
        PeerRead = x.Participants.Where(p => p.Kind == ParticipantKind.Agent).Max(p => (long?)p.LastReadSeq) ?? 0,
        Unread = _dbContext.Set<ConversationMessage>().Count(m => m.ConversationId == x.Id && m.SenderKind == ParticipantKind.Agent
            && m.Seq > x.Participants.Where(p => p.UserId == me).Select(p => p.LastReadSeq).FirstOrDefault()),
        LastText = _dbContext.Set<ConversationMessage>().Where(m => m.ConversationId == x.Id && m.Seq == x.LastSeq).Select(m => m.Text).FirstOrDefault()
    });

    private static CustomerConversation Describe(Row x) => new(x.Id, x.Status, x.Version, x.CreatedOn, x.LastMessageOn, x.AgentName,
        x.LastSeq, x.Read, x.PeerRead, x.Unread, ChatMapping.Preview(x.LastText));
}
