using System;
using System.Globalization;
using System.Linq;
using VibeCommerce.Infrastructure.Json;
using VibeCommerce.Module.Chat.Models;
using VibeCommerce.Module.Core.Extensions;
using VibeCommerce.Module.Core.Services;

namespace VibeCommerce.Module.Chat.Services;

/// <summary>A message with its sender's name, read once and shown to several people.</summary>
public sealed record MessageRow(ConversationMessage Message, string SenderName);

public static class ChatMapping
{
    public const int PreviewLength = 120;

    public static bool IsGuest(string email) => email?.EndsWith(WorkContext.GuestEmailDomain, StringComparison.OrdinalIgnoreCase) == true;

    public static IQueryable<MessageRow> WithSender(this IQueryable<ConversationMessage> messages) => messages.Select(x => new MessageRow(x, x.Sender.FullName));

    /// <summary>The message as <paramref name="viewerId"/> sees it: no account ids.</summary>
    public static ChatMessageVm For(this MessageRow row, long viewerId, IMediaService media)
    {
        var message = row.Message;
        var card = VibeJson.Deserialize<ChatCard>(message.Context);
        return new ChatMessageVm(message.Id, message.ConversationId, message.Seq, message.ClientMessageId, message.SenderKind, row.SenderName,
            message.SenderId == viewerId, message.Type, message.Text,
            card == null ? null : new ChatCardVm(card.ReferenceId, card.Title, string.IsNullOrEmpty(card.Image) ? null : media.GetMediaUrl(card.Image), card.Slug, card.OrderStatus),
            message.CreatedOn);
    }

    /// <summary>First words of a message for a list.</summary>
    public static string Preview(string text)
    {
        var line = text?.ReplaceLineEndings(" ");
        return line == null || line.Length <= PreviewLength ? line : line[..PreviewLength].TrimEnd() + "…";
    }

    /// <summary>Place in a list ordered by last message (newest first), then id.</summary>
    public static string Cursor(DateTimeOffset lastMessageOn, long id) => string.Create(CultureInfo.InvariantCulture, $"{lastMessageOn.UtcTicks}-{id}");

    /// <summary>False when <paramref name="cursor"/> is not one of ours; nothing (null) is the beginning.</summary>
    public static bool TryReadCursor(string cursor, out (DateTimeOffset LastMessageOn, long Id)? position)
    {
        position = null;
        if (string.IsNullOrEmpty(cursor))
        {
            return true;
        }

        var parts = cursor.Split('-');
        if (parts.Length != 2 || !long.TryParse(parts[0], NumberStyles.None, CultureInfo.InvariantCulture, out var ticks)
            || !long.TryParse(parts[1], NumberStyles.None, CultureInfo.InvariantCulture, out var id) || ticks > DateTimeOffset.MaxValue.UtcTicks)
        {
            return false;
        }

        position = (new DateTimeOffset(ticks, TimeSpan.Zero), id);
        return true;
    }

    /// <summary>Conversations after <paramref name="position"/> in that order.</summary>
    public static IQueryable<Conversation> After(this IQueryable<Conversation> query, (DateTimeOffset LastMessageOn, long Id)? position)
    {
        if (position is { } p)
        {
            query = query.Where(x => x.LastMessageOn < p.LastMessageOn || (x.LastMessageOn == p.LastMessageOn && x.Id > p.Id));
        }

        return query.OrderByDescending(x => x.LastMessageOn).ThenBy(x => x.Id);
    }
}
