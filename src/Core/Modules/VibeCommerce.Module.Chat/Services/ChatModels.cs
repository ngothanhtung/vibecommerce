using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using VibeCommerce.Module.Chat.Models;

namespace VibeCommerce.Module.Chat.Services;

/// <summary>A message to send. Who sends it and what a card shows are decided by the server.</summary>
public class SendMessageInput
{
    public const int MaxLength = 4000;

    /// <summary>A UUID made by the client. Sending again with the same one never adds a second message.</summary>
    public Guid ClientMessageId { get; set; }

    /// <summary>text (1), product (2) or order (3).</summary>
    public ChatMessageType Type { get; set; } = ChatMessageType.Text;

    /// <summary>Plain text, 1 to 4,000 characters.</summary>
    public string Text { get; set; }

    /// <summary>Product or order of the card; only for those types.</summary>
    public long? ReferenceId { get; set; }
}

public class StartConversationInput
{
    /// <summary>A UUID made by the client. The same one with the same message gives the same conversation back.</summary>
    public Guid ClientRequestId { get; set; }

    [Required]
    public SendMessageInput FirstMessage { get; set; }
}

public class MarkReadInput
{
    /// <summary>Number of the newest message that was seen.</summary>
    public long ThroughSeq { get; set; }
}

/// <param name="Title">Product name or order number.</param>
/// <param name="ImageUrl">Product photo.</param>
/// <param name="Slug">Address of the product in the shop.</param>
/// <param name="OrderStatus">Status of the order when the message was sent.</param>
public sealed record ChatCardVm(long ReferenceId, string Title, string ImageUrl, string Slug, int? OrderStatus);

/// <param name="Seq">Place in the conversation: 1, 2, 3…</param>
/// <param name="ClientMessageId">The id the sender's client made, to recognise an own message that is still being sent.</param>
/// <param name="SenderDisplayName">Shown name; never an account id or email.</param>
/// <param name="IsMine">Sent by the account reading it.</param>
public sealed record ChatMessageVm(long Id, long ConversationId, long Seq, Guid ClientMessageId, ParticipantKind SenderKind, string SenderDisplayName,
    bool IsMine, ChatMessageType Type, string Text, ChatCardVm Context, DateTimeOffset CreatedOn);

/// <param name="Items">Oldest first.</param>
/// <param name="HasMore">There are more in the direction that was asked for.</param>
/// <param name="LastSeq">Number of the conversation's newest message.</param>
public sealed record ChatMessagePage(IList<ChatMessageVm> Items, bool HasMore, long LastSeq);

public sealed record ChatReadVm(long LastReadSeq);

public sealed record ChatJoinVm(long LastSeq, long Version);

/// <param name="IsNew">False when the request had already been carried out.</param>
public sealed record StartedConversation(long ConversationId, ChatMessageVm Message, bool IsNew);
