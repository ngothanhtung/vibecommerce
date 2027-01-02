using System;
using System.Collections.Generic;
using System.Globalization;
using Microsoft.Extensions.Configuration;

namespace VibeCommerce.Module.Chat.Services;

/// <summary>Live chat settings (app settings "Chat.*"; every host reads new values at once after the "settings" notification).</summary>
public sealed class ChatSettings
{
    public const string Prefix = "Chat.";

    /// <summary>Off = no chat button, every chat endpoint and hub refuses, open connections are closed. Nothing is deleted.</summary>
    public bool Enabled { get; set; }

    /// <summary>Hours after the last message a guest can still read a conversation (signed-in customers always can).</summary>
    public int GuestHistoryHours { get; set; } = 24;

    /// <summary>Messages one person may send per minute.</summary>
    public int MessagesPerMinute { get; set; } = 30;

    /// <summary>Conversations one IP address may start per minute.</summary>
    public int NewConversationsPerMinute { get; set; } = 5;

    public static ChatSettings Read(IConfiguration configuration)
    {
        // Typed by hand on the settings page: a field left empty or with text in it is the default, never an error in the middle of a chat.
        int Number(string name, int fallback, int max) =>
            int.TryParse(configuration[Prefix + name], NumberStyles.Integer, CultureInfo.InvariantCulture, out var value) && value > 0 ? Math.Min(value, max) : fallback;
        var d = new ChatSettings();
        return new ChatSettings
        {
            Enabled = string.Equals(configuration[Prefix + nameof(Enabled)], "true", StringComparison.OrdinalIgnoreCase),
            GuestHistoryHours = Number(nameof(GuestHistoryHours), d.GuestHistoryHours, 24 * 365),
            MessagesPerMinute = Number(nameof(MessagesPerMinute), d.MessagesPerMinute, 600),
            NewConversationsPerMinute = Number(nameof(NewConversationsPerMinute), d.NewConversationsPerMinute, 600)
        };
    }

    public IReadOnlyDictionary<string, string> ToAppSettings() => new Dictionary<string, string>
    {
        [Prefix + nameof(Enabled)] = Enabled ? "true" : "false",
        [Prefix + nameof(GuestHistoryHours)] = GuestHistoryHours.ToString(CultureInfo.InvariantCulture),
        [Prefix + nameof(MessagesPerMinute)] = MessagesPerMinute.ToString(CultureInfo.InvariantCulture),
        [Prefix + nameof(NewConversationsPerMinute)] = NewConversationsPerMinute.ToString(CultureInfo.InvariantCulture)
    };
}
