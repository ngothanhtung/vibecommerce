using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using VibeCommerce.Infrastructure.Models;
using VibeCommerce.Module.Core.Models;

namespace VibeCommerce.Module.Chat.Models;

public enum ConversationStatus
{
    /// <summary>Nobody has taken it yet.</summary>
    Waiting = 10,

    /// <summary>A staff member is on it.</summary>
    Active = 20,

    /// <summary>The staff member waits for the customer's answer.</summary>
    Pending = 30,

    /// <summary>Settled; the customer writing again opens it again.</summary>
    Resolved = 40,

    /// <summary>Read only. The customer starts a new one.</summary>
    Closed = 50
}

public enum ParticipantKind
{
    Customer = 1,
    Agent = 2
}

public enum ChatMessageType
{
    Text = 1,

    /// <summary>A question with a product card.</summary>
    Product = 2,

    /// <summary>A question with the card of one of the customer's own orders.</summary>
    Order = 3
}

/// <summary>A customer's (or guest's) conversation with the store. Never deleted: it is the record of what was said.</summary>
public class Conversation : EntityBase
{
    public long CustomerId { get; set; }

    public User Customer { get; set; }

    /// <summary>The one staff member who answers; null = waiting, or closed without one.</summary>
    public long? AssignedAgentId { get; set; }

    public User AssignedAgent { get; set; }

    public ConversationStatus Status { get; set; } = ConversationStatus.Waiting;

    /// <summary>
    /// Raised by every change of status or assignment (not by a message that changes neither, so a customer who keeps
    /// typing does not make claiming fail). Changes name the version they were decided on.
    /// </summary>
    public long Version { get; set; } = 1;

    /// <summary>Number of the newest message; 1, 2, 3… without holes.</summary>
    public long LastSeq { get; set; }

    public DateTimeOffset LastMessageOn { get; set; }

    /// <summary>First answer by staff; set once.</summary>
    public DateTimeOffset? FirstResponseOn { get; set; }

    public DateTimeOffset? ClosedOn { get; set; }

    /// <summary>Id the browser made for starting it: the same one again is the same conversation.</summary>
    public Guid ClientRequestId { get; set; }

    /// <summary>Hex SHA-256 of the first message, to tell a resend from another request with the same id.</summary>
    [Required]
    [StringLength(64)]
    public string RequestHash { get; set; }

    public DateTimeOffset CreatedOn { get; set; }

    public DateTimeOffset LatestUpdatedOn { get; set; }

    public IList<ConversationParticipant> Participants { get; protected set; } = [];
}

/// <summary>Somebody who takes or took part, and how far they have read.</summary>
public class ConversationParticipant : EntityBase
{
    public long ConversationId { get; set; }

    public Conversation Conversation { get; set; }

    public long UserId { get; set; }

    public User User { get; set; }

    public ParticipantKind Kind { get; set; }

    public DateTimeOffset JoinedOn { get; set; }

    /// <summary>When a staff member handed it over; null = still on it.</summary>
    public DateTimeOffset? LeftOn { get; set; }

    /// <summary>Only ever goes up.</summary>
    public long LastReadSeq { get; set; }
}

/// <summary>A message both sides see. Never edited or deleted.</summary>
public class ConversationMessage : EntityBase
{
    public long ConversationId { get; set; }

    public Conversation Conversation { get; set; }

    public long Seq { get; set; }

    public long SenderId { get; set; }

    public User Sender { get; set; }

    public ParticipantKind SenderKind { get; set; }

    /// <summary>Id the sender's browser made: sending again after a lost answer finds the message instead of adding one.</summary>
    public Guid ClientMessageId { get; set; }

    public ChatMessageType Type { get; set; } = ChatMessageType.Text;

    /// <summary>Plain text, never HTML.</summary>
    [Required]
    [StringLength(4000)]
    public string Text { get; set; }

    /// <summary>The card as the server read it when the message was sent (JSON of <see cref="ChatCard"/>). No foreign key: products and orders come and go.</summary>
    public string Context { get; set; }

    public DateTimeOffset CreatedOn { get; set; }
}

/// <summary>Who had the conversation when: every claim, transfer, release and reopening.</summary>
public class ConversationAssignment : EntityBase
{
    public long ConversationId { get; set; }

    public Conversation Conversation { get; set; }

    public long? FromAgentId { get; set; }

    public User FromAgent { get; set; }

    public long? ToAgentId { get; set; }

    public User ToAgent { get; set; }

    /// <summary>Null = the system (the staff member may not answer any more).</summary>
    public long? ChangedById { get; set; }

    public User ChangedBy { get; set; }

    [StringLength(500)]
    public string Reason { get; set; }

    public DateTimeOffset CreatedOn { get; set; }
}

/// <summary>A note between staff. Kept apart from the messages: no number of the conversation, no event to the customer.</summary>
public class ConversationNote : EntityBase
{
    public long ConversationId { get; set; }

    public Conversation Conversation { get; set; }

    public long AuthorId { get; set; }

    public User Author { get; set; }

    [Required]
    [StringLength(4000)]
    public string Text { get; set; }

    public DateTimeOffset CreatedOn { get; set; }
}

/// <summary>What a product or order card shows, read by the server and kept as it was when sent.</summary>
/// <param name="Title">Product name or order number.</param>
/// <param name="Image">File name in the media storage.</param>
/// <param name="Slug">Address of the product in the shop.</param>
/// <param name="OrderStatus">Status of the order at that moment.</param>
public sealed record ChatCard(long ReferenceId, string Title, string Image = null, string Slug = null, int? OrderStatus = null);
