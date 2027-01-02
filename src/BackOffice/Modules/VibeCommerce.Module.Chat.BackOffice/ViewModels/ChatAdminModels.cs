using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using VibeCommerce.Module.Chat.Models;

namespace VibeCommerce.Module.Chat.BackOffice.ViewModels;

/// <summary>Which conversations a list shows.</summary>
public enum ConversationScope
{
    /// <summary>Nobody has taken them.</summary>
    Waiting,

    /// <summary>Assigned to the signed-in staff member.</summary>
    Mine,

    /// <summary>Everything; only for support.manage.</summary>
    All
}

/// <summary>
/// A conversation in the inbox. Somebody who may not read it (it waits, and they do not manage) gets its number, times, status
/// and version, and null for everything else.
/// </summary>
/// <param name="Preview">First words of the newest message; never of a note.</param>
/// <param name="UnreadCount">Messages of the customer the staff member in charge has not read.</param>
public sealed record ConversationListItem(long Id, ConversationStatus Status, long Version, DateTimeOffset CreatedOn, DateTimeOffset LastMessageOn,
    string CustomerName = null, bool? IsGuest = null, long? AssignedAgentId = null, string AssignedAgentName = null, bool? IsMine = null,
    string Preview = null, ParticipantKind? PreviewKind = null, int? UnreadCount = null);

/// <param name="NextCursor">Pass it back for the next page; null = the end.</param>
/// <param name="WaitingCount">Customers waiting now, whatever the list shows.</param>
/// <param name="OldestWaitingOn">Since when the one waiting longest waits.</param>
public sealed record ConversationList(IList<ConversationListItem> Items, string NextCursor, int WaitingCount, DateTimeOffset? OldestWaitingOn);

/// <param name="ByName">Null = the system.</param>
public sealed record ConversationAssignmentItem(DateTimeOffset CreatedOn, string FromName, string ToName, string ByName, string Reason);

/// <param name="LastReadSeq">How far the signed-in staff member has read (0 when they never had it).</param>
/// <param name="PeerReadSeq">How far the customer has read.</param>
/// <param name="CanWrite">The signed-in staff member is in charge: they answer, mark as read and show as typing.</param>
/// <param name="CanManage">They may assign, transfer and reopen it.</param>
public sealed record ConversationDetail(long Id, ConversationStatus Status, long Version, DateTimeOffset CreatedOn, DateTimeOffset LastMessageOn,
    DateTimeOffset? FirstResponseOn, DateTimeOffset? ClosedOn, long CustomerId, string CustomerName, bool IsGuest, long? AssignedAgentId, string AssignedAgentName,
    long LastSeq, long LastReadSeq, long PeerReadSeq, int UnreadCount, bool CanWrite, bool CanManage, IList<ConversationAssignmentItem> Assignments);

public sealed record ChatAgentOption(long Id, string DisplayName);

public class ClaimConversationForm
{
    /// <summary>Version of the conversation the decision was made on.</summary>
    public long ExpectedVersion { get; set; }
}

public class TransferConversationForm
{
    public long AgentId { get; set; }

    public long ExpectedVersion { get; set; }

    [StringLength(500)]
    public string Reason { get; set; }
}

public class ConversationStatusForm
{
    /// <summary>pending (30), resolved (40), closed (50), or waiting (10) to reopen a closed one.</summary>
    public ConversationStatus Status { get; set; }

    public long ExpectedVersion { get; set; }
}

public class ConversationNoteForm
{
    /// <summary>Plain text, 1 to 4,000 characters. Only staff ever see it.</summary>
    public string Text { get; set; }
}

public sealed record ConversationNoteVm(long Id, string AuthorName, bool IsMine, string Text, DateTimeOffset CreatedOn);

/// <param name="Items">Oldest first.</param>
/// <param name="HasMore">There are older ones: ask again with the first id as beforeId.</param>
public sealed record ConversationNotePage(IList<ConversationNoteVm> Items, bool HasMore);
