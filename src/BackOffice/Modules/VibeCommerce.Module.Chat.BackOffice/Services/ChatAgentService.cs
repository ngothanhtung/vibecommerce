using System;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using VibeCommerce.Infrastructure;
using VibeCommerce.Module.Chat.BackOffice.ViewModels;
using VibeCommerce.Module.Chat.Models;
using VibeCommerce.Module.Chat.Realtime;
using VibeCommerce.Module.Chat.Services;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Core.Services;

namespace VibeCommerce.Module.Chat.BackOffice.Services;

/// <summary>
/// The staff side of live chat: the inbox, who is in charge, the status and the internal notes. Writing and reading messages is
/// <see cref="IChatService"/>. The staff member is always named by id and their rights are read from the database; failures are
/// <see cref="ChatErrors"/>.
/// </summary>
public interface IChatAgentService
{
    Task<Result<ConversationList>> GetList(long agentId, ConversationScope scope, ConversationStatus? status, string cursor, int? limit);

    Task<Result<ConversationDetail>> Get(long agentId, long id);

    /// <summary>Takes a waiting conversation. Of several at once, one gets it.</summary>
    Task<Result<ConversationListItem>> Claim(long agentId, long id, ClaimConversationForm form);

    /// <summary>
    /// Hands it to a colleague (by whoever is in charge), or assigns it (by a manager; a waiting one too). Somebody who may not
    /// read it any more afterwards gets its number, status and version back.
    /// </summary>
    Task<Result<ConversationListItem>> Transfer(long agentId, long id, TransferConversationForm form);

    Task<Result<ConversationListItem>> ChangeStatus(long agentId, long id, ConversationStatusForm form);

    /// <summary>Who a conversation can be handed to.</summary>
    Task<Result<ChatAgentOption[]>> GetAgents(long agentId);

    Task<Result<ConversationNotePage>> GetNotes(long agentId, long id, long? beforeId, int? limit);

    Task<Result<ConversationNoteVm>> AddNote(long agentId, long id, ConversationNoteForm form);

    /// <summary>Sends the open conversations of staff who may not answer any more back to the queue; returns how many.</summary>
    Task<int> ReleaseLost();
}

public class ChatAgentService(VibeDbContext dbContext, IChatAccess access, IConfiguration configuration, IAuditLogger auditLogger) : IChatAgentService
{
    private const int DefaultPageSize = 30;
    private const int MaxPageSize = 100;

    private readonly VibeDbContext _dbContext = dbContext;
    private readonly IChatAccess _access = access;
    private readonly IConfiguration _configuration = configuration;
    private readonly IAuditLogger _auditLogger = auditLogger;

    private bool Enabled => ChatSettings.Read(_configuration).Enabled;

    public async Task<Result<ConversationList>> GetList(long agentId, ConversationScope scope, ConversationStatus? status, string cursor, int? limit)
    {
        var agent = await FindAgent(agentId);
        if (!agent.Success)
        {
            return Result.Fail<ConversationList>(agent.Error);
        }

        var me = agent.Value;
        if (!Enum.IsDefined(scope) || limit <= 0 || !ChatMapping.TryReadCursor(cursor, out var position))
        {
            return Result.Fail<ConversationList>(ChatErrors.InvalidRequest);
        }

        if (scope switch { ConversationScope.Waiting => !me.CanView, ConversationScope.Mine => !me.CanHandle, _ => !me.CanManage })
        {
            return Result.Fail<ConversationList>(ChatErrors.Forbidden);
        }

        var all = _dbContext.Set<Conversation>().AsNoTracking();
        var waiting = all.Where(x => x.Status == ConversationStatus.Waiting);
        var query = scope switch
        {
            ConversationScope.Waiting => waiting,
            ConversationScope.Mine => all.Where(x => x.AssignedAgentId == agentId),
            _ => all
        };
        if (status is { } wanted && scope != ConversationScope.Waiting)
        {
            query = query.Where(x => x.Status == wanted);
        }

        var size = Math.Min(limit ?? DefaultPageSize, MaxPageSize);
        var page = await Rows(query.After(position).Take(size + 1)).ToListAsync();
        var items = page.Take(size).Select(x => Item(me, x)).ToList();

        var count = me.CanView ? await waiting.CountAsync() : 0;
        var oldest = count == 0 ? null : await waiting.MinAsync(x => (DateTimeOffset?)x.CreatedOn);
        return Result.Ok(new ConversationList(items, page.Count > size ? ChatMapping.Cursor(items[^1].LastMessageOn, items[^1].Id) : null, count, oldest));
    }

    public async Task<Result<ConversationDetail>> Get(long agentId, long id)
    {
        var agent = await FindAgent(agentId);
        return agent.Success ? await Describe(agent.Value, id) : Result.Fail<ConversationDetail>(agent.Error);
    }

    public async Task<Result<ConversationListItem>> Claim(long agentId, long id, ClaimConversationForm form) =>
        await Change(agentId, id, form?.ExpectedVersion, "chat.claim", async (me, conversation) =>
        {
            if (!me.CanHandle)
            {
                return ChatErrors.Forbidden;
            }

            if (conversation.AssignedAgentId != null)
            {
                return ChatErrors.AlreadyAssigned;
            }

            if (conversation.Status != ConversationStatus.Waiting || conversation.Version != form.ExpectedVersion)
            {
                return ChatErrors.StaleVersion;
            }

            await ConversationFlow.Assign(_dbContext, conversation, agentId, agentId, null);
            ConversationFlow.SetStatus(conversation, ConversationStatus.Active);
            return null;
        }, _ => "took the conversation");

    public async Task<Result<ConversationListItem>> Transfer(long agentId, long id, TransferConversationForm form)
    {
        if (form?.Reason?.Length > 500)
        {
            return Result.Fail<ConversationListItem>(ChatErrors.InvalidRequest);
        }

        return await Change(agentId, id, form?.ExpectedVersion, "chat.transfer", async (me, conversation) =>
        {
            if (!me.CanRead(conversation))
            {
                return ChatErrors.NotFound;
            }

            if (conversation.Version != form.ExpectedVersion)
            {
                return ChatErrors.StaleVersion;
            }

            if (!ConversationFlow.IsOpen(conversation.Status))
            {
                return ChatErrors.InvalidTransition;
            }

            if (form.AgentId == conversation.AssignedAgentId || !await _access.Agents().AnyAsync(x => x.Id == form.AgentId))
            {
                return ChatErrors.AgentUnavailable;
            }

            await ConversationFlow.Assign(_dbContext, conversation, form.AgentId, agentId, form.Reason);
            if (conversation.Status == ConversationStatus.Waiting)
            {
                ConversationFlow.SetStatus(conversation, ConversationStatus.Active);
            }

            return null;
        }, x => $"staff {x.Agent?.ToString() ?? "none"} → {form.AgentId}");
    }

    public async Task<Result<ConversationListItem>> ChangeStatus(long agentId, long id, ConversationStatusForm form) =>
        await Change(agentId, id, form?.ExpectedVersion, "chat.status", async (me, conversation) =>
        {
            if (!me.CanRead(conversation))
            {
                return ChatErrors.NotFound;
            }

            if (conversation.Version != form.ExpectedVersion)
            {
                return ChatErrors.StaleVersion;
            }

            if (!ConversationFlow.CanChange(conversation.Status, form.Status, me.CanManage))
            {
                return ChatErrors.InvalidTransition;
            }

            // Reopened: whoever is free takes it, not necessarily who closed it.
            if (form.Status == ConversationStatus.Waiting && conversation.AssignedAgentId != null)
            {
                await ConversationFlow.Assign(_dbContext, conversation, null, agentId, null);
            }

            ConversationFlow.SetStatus(conversation, form.Status);
            return null;
        }, x => $"{x.Status} → {form.Status}");

    public async Task<Result<ChatAgentOption[]>> GetAgents(long agentId)
    {
        var agent = await FindAgent(agentId);
        if (!agent.Success || !(agent.Value.CanHandle || agent.Value.CanManage))
        {
            return Result.Fail<ChatAgentOption[]>(agent.Success ? ChatErrors.Forbidden : agent.Error);
        }

        return Result.Ok(await _access.Agents().OrderBy(x => x.FullName).ThenBy(x => x.Id).Select(x => new ChatAgentOption(x.Id, x.FullName)).ToArrayAsync());
    }

    public async Task<Result<ConversationNotePage>> GetNotes(long agentId, long id, long? beforeId, int? limit)
    {
        var found = await FindReadable(agentId, id);
        if (!found.Success)
        {
            return Result.Fail<ConversationNotePage>(found.Error);
        }

        if (limit <= 0)
        {
            return Result.Fail<ConversationNotePage>(ChatErrors.InvalidRequest);
        }

        var size = Math.Min(limit ?? DefaultPageSize, MaxPageSize);
        var notes = await _dbContext.Set<ConversationNote>().AsNoTracking()
            .Where(x => x.ConversationId == id && (beforeId == null || x.Id < beforeId))
            .OrderByDescending(x => x.Id).Take(size + 1)
            .Select(x => new ConversationNoteVm(x.Id, x.Author.FullName, x.AuthorId == agentId, x.Text, x.CreatedOn))
            .ToListAsync();
        return Result.Ok(new ConversationNotePage([.. notes.Take(size).Reverse()], notes.Count > size));
    }

    public async Task<Result<ConversationNoteVm>> AddNote(long agentId, long id, ConversationNoteForm form)
    {
        var found = await FindReadable(agentId, id);
        if (!found.Success)
        {
            return Result.Fail<ConversationNoteVm>(found.Error);
        }

        var text = form?.Text?.Replace("\0", "").Trim();
        if (string.IsNullOrEmpty(text) || text.Length > SendMessageInput.MaxLength)
        {
            return Result.Fail<ConversationNoteVm>(ChatErrors.InvalidMessage);
        }

        var note = new ConversationNote { ConversationId = id, AuthorId = agentId, Text = text, CreatedOn = DateTimeOffset.UtcNow };
        _dbContext.Add(note);
        await _dbContext.SaveChangesAsync();
        return Result.Ok(new ConversationNoteVm(note.Id, found.Value.Name, true, note.Text, note.CreatedOn));
    }

    public async Task<int> ReleaseLost()
    {
        var agents = _access.Agents().Select(x => x.Id);
        var lost = await _dbContext.Set<Conversation>().AsNoTracking()
            .Where(x => x.AssignedAgentId != null && (x.Status == ConversationStatus.Active || x.Status == ConversationStatus.Pending) && !agents.Contains(x.AssignedAgentId.Value))
            .Select(x => x.Id).ToListAsync();
        var released = 0;
        foreach (var id in lost)
        {
            await using var transaction = await _dbContext.Database.BeginTransactionAsync();
            var conversation = await ConversationFlow.Lock(_dbContext, id);
            if (conversation?.AssignedAgentId is not { } agentId || conversation.Status is not (ConversationStatus.Active or ConversationStatus.Pending)
                || await _access.Agents().AnyAsync(x => x.Id == agentId))
            {
                continue;
            }

            await ConversationFlow.Assign(_dbContext, conversation, null, null, null);
            ConversationFlow.SetStatus(conversation, ConversationStatus.Waiting);
            await _dbContext.SaveChangesAsync();
            await ChatSignals.Send(_dbContext, ChatSignal.ForConversation(conversation, agentId));
            await transaction.CommitAsync();
            released++;
        }

        return released;
    }

    /// <summary>
    /// One change under the row lock: <paramref name="change"/> checks and applies it (null = done, else the error code), then it
    /// is saved, signalled and written to the audit log (ids and states only).
    /// </summary>
    private async Task<Result<ConversationListItem>> Change(long agentId, long id, long? expectedVersion, string action,
        Func<ChatParty, Conversation, Task<string>> change, Func<(long? Agent, ConversationStatus Status), string> describe)
    {
        if (expectedVersion == null)
        {
            return Result.Fail<ConversationListItem>(ChatErrors.InvalidRequest);
        }

        (long? Agent, ConversationStatus Status) before;
        ChatParty me;
        await using (var transaction = await _dbContext.Database.BeginTransactionAsync())
        {
            var conversation = await ConversationFlow.Lock(_dbContext, id);
            var agent = await FindAgent(agentId);
            if (!agent.Success || conversation == null)
            {
                return Result.Fail<ConversationListItem>(agent.Success ? ChatErrors.NotFound : agent.Error);
            }

            me = agent.Value;
            before = (conversation.AssignedAgentId, conversation.Status);
            if (await change(me, conversation) is { } error)
            {
                return Result.Fail<ConversationListItem>(error);
            }

            await _dbContext.SaveChangesAsync();
            await ChatSignals.Send(_dbContext, ChatSignal.ForConversation(conversation, before.Agent));
            await transaction.CommitAsync();
        }

        await _auditLogger.Log(action, describe(before), "conversation", id.ToString(System.Globalization.CultureInfo.InvariantCulture));
        return Result.Ok(Item(me, await Rows(_dbContext.Set<Conversation>().AsNoTracking().Where(x => x.Id == id)).SingleAsync()));
    }

    private async Task<Result<ChatParty>> FindAgent(long agentId)
    {
        if (!Enabled)
        {
            return Result.Fail<ChatParty>(ChatErrors.Disabled);
        }

        return await _access.GetAgent(agentId) is { } agent ? Result.Ok(agent) : Result.Fail<ChatParty>(ChatErrors.Forbidden);
    }

    private async Task<Result<ChatParty>> FindReadable(long agentId, long id)
    {
        var agent = await FindAgent(agentId);
        if (!agent.Success)
        {
            return agent;
        }

        var conversation = await _dbContext.Set<Conversation>().AsNoTracking().FirstOrDefaultAsync(x => x.Id == id);
        return conversation != null && agent.Value.CanRead(conversation) ? agent : Result.Fail<ChatParty>(ChatErrors.NotFound);
    }

    private sealed record Row(Conversation Conversation, string CustomerName, string CustomerEmail, string AgentName, string LastText, ParticipantKind? LastKind, int Unread);

    private IQueryable<Row> Rows(IQueryable<Conversation> conversations) => conversations.Select(x => new Row(x, x.Customer.FullName, x.Customer.Email, x.AssignedAgent.FullName,
        _dbContext.Set<ConversationMessage>().Where(m => m.ConversationId == x.Id && m.Seq == x.LastSeq).Select(m => m.Text).FirstOrDefault(),
        _dbContext.Set<ConversationMessage>().Where(m => m.ConversationId == x.Id && m.Seq == x.LastSeq).Select(m => (ParticipantKind?)m.SenderKind).FirstOrDefault(),
        _dbContext.Set<ConversationMessage>().Count(m => m.ConversationId == x.Id && m.SenderKind == ParticipantKind.Customer
            && m.Seq > (x.Participants.Where(p => p.UserId == x.AssignedAgentId).Select(p => (long?)p.LastReadSeq).FirstOrDefault() ?? 0))));

    /// <summary>What <paramref name="me"/> may know of a conversation in a list.</summary>
    private static ConversationListItem Item(ChatParty me, Row row)
    {
        var c = row.Conversation;
        return me.CanRead(c)
            ? new ConversationListItem(c.Id, c.Status, c.Version, c.CreatedOn, c.LastMessageOn, row.CustomerName, ChatMapping.IsGuest(row.CustomerEmail),
                c.AssignedAgentId, row.AgentName, c.AssignedAgentId == me.UserId, ChatMapping.Preview(row.LastText), row.LastKind, row.Unread)
            : new ConversationListItem(c.Id, c.Status, c.Version, c.CreatedOn, c.LastMessageOn);
    }

    private async Task<Result<ConversationDetail>> Describe(ChatParty me, long id)
    {
        var row = await _dbContext.Set<Conversation>().AsNoTracking().Where(x => x.Id == id)
            .Select(x => new
            {
                Conversation = x,
                CustomerName = x.Customer.FullName,
                CustomerEmail = x.Customer.Email,
                AgentName = x.AssignedAgent.FullName,
                MyRead = x.Participants.Where(p => p.UserId == me.UserId).Select(p => p.LastReadSeq).FirstOrDefault(),
                CustomerRead = x.Participants.Where(p => p.UserId == x.CustomerId).Select(p => p.LastReadSeq).FirstOrDefault()
            })
            .FirstOrDefaultAsync();
        if (row == null || !me.CanRead(row.Conversation))
        {
            return Result.Fail<ConversationDetail>(ChatErrors.NotFound);
        }

        var c = row.Conversation;
        var unread = await _dbContext.Set<ConversationMessage>().CountAsync(m => m.ConversationId == id && m.SenderKind == ParticipantKind.Customer && m.Seq > row.MyRead);
        var assignments = await _dbContext.Set<ConversationAssignment>().AsNoTracking().Where(x => x.ConversationId == id).OrderBy(x => x.Id)
            .Select(x => new ConversationAssignmentItem(x.CreatedOn, x.FromAgent.FullName, x.ToAgent.FullName, x.ChangedBy.FullName, x.Reason)).ToListAsync();
        return Result.Ok(new ConversationDetail(c.Id, c.Status, c.Version, c.CreatedOn, c.LastMessageOn, c.FirstResponseOn, c.ClosedOn, c.CustomerId, row.CustomerName,
            ChatMapping.IsGuest(row.CustomerEmail), c.AssignedAgentId, row.AgentName, c.LastSeq, row.MyRead, row.CustomerRead, unread, me.CanWrite(c), me.CanManage, assignments));
    }
}
