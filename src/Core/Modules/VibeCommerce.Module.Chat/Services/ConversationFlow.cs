using System;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using VibeCommerce.Module.Chat.Data;
using VibeCommerce.Module.Chat.Models;
using VibeCommerce.Module.Core.Data;

namespace VibeCommerce.Module.Chat.Services;

/// <summary>The rules of a conversation's life and the writes they come with. Callers hold the row lock (<see cref="Lock"/>) and save.</summary>
public static class ConversationFlow
{
    /// <summary>Changes staff make with the status buttons. Everything else follows from messages, claiming and transferring.</summary>
    public static bool CanChange(ConversationStatus from, ConversationStatus to, bool canManage) => (from, to) switch
    {
        (ConversationStatus.Active, ConversationStatus.Pending) => true,
        // From pending too: a customer who never answers must not keep the conversation open for ever.
        (ConversationStatus.Active or ConversationStatus.Pending, ConversationStatus.Resolved) => true,
        (ConversationStatus.Resolved, ConversationStatus.Closed) => true,
        (ConversationStatus.Closed, ConversationStatus.Waiting) => canManage,
        _ => false
    };

    /// <summary>Somebody has (or waits for) it: what goes back to the queue when the staff member may not answer any more.</summary>
    public static bool IsOpen(ConversationStatus status) => status is ConversationStatus.Waiting or ConversationStatus.Active or ConversationStatus.Pending;

    /// <summary>The conversation, locked until the transaction ends; null when there is none.</summary>
    public static async Task<Conversation> Lock(VibeDbContext db, long id)
    {
        // A copy read before the lock would hide what was saved in between.
        if (db.Set<Conversation>().Local.FindEntry(id) is { } stale)
        {
            stale.State = EntityState.Detached;
        }

#pragma warning disable EF1002 // the table name is a constant
        return (await db.Set<Conversation>().FromSqlRaw($"SELECT * FROM {ChatCustomModelBuilder.ConversationsTable} WHERE \"Id\" = {{0}} FOR UPDATE", id).ToListAsync()).SingleOrDefault();
#pragma warning restore EF1002
    }

    /// <summary>
    /// Gives the conversation to <paramref name="agentId"/>, or to nobody (null), and keeps the history.
    /// <paramref name="changedById"/> null = the system.
    /// </summary>
    public static async Task Assign(VibeDbContext db, Conversation conversation, long? agentId, long? changedById, string reason)
    {
        var now = DateTimeOffset.UtcNow;
        db.Add(new ConversationAssignment
        {
            ConversationId = conversation.Id,
            FromAgentId = conversation.AssignedAgentId,
            ToAgentId = agentId,
            ChangedById = changedById,
            Reason = string.IsNullOrWhiteSpace(reason) ? null : reason.Trim(),
            CreatedOn = now
        });
        var previous = conversation.AssignedAgentId;
        var agents = await db.Set<ConversationParticipant>()
            .Where(x => x.ConversationId == conversation.Id && (x.UserId == previous || x.UserId == agentId)).ToListAsync();
        if (agents.Find(x => x.UserId == previous) is { } left)
        {
            left.LeftOn = now;
        }

        if (agentId is { } id)
        {
            if (agents.Find(x => x.UserId == id) is { } back)
            {
                back.LeftOn = null;
            }
            else
            {
                db.Add(new ConversationParticipant { ConversationId = conversation.Id, UserId = id, Kind = ParticipantKind.Agent, JoinedOn = now });
            }
        }

        conversation.AssignedAgentId = agentId;
        Touch(conversation);
    }

    public static void SetStatus(Conversation conversation, ConversationStatus status)
    {
        conversation.Status = status;
        conversation.ClosedOn = status == ConversationStatus.Closed ? DateTimeOffset.UtcNow : null;
        Touch(conversation);
    }

    private static void Touch(Conversation conversation)
    {
        conversation.Version++;
        conversation.LatestUpdatedOn = DateTimeOffset.UtcNow;
    }
}
