using VibeCommerce.Module.Chat.Models;

namespace VibeCommerce.Module.Chat.Realtime;

/// <summary>Names of the events the hubs send to browsers.</summary>
public static class ChatEvents
{
    /// <summary>A <see cref="Services.ChatMessageVm"/>.</summary>
    public const string MessageReceived = "MessageReceived";

    /// <summary><see cref="ConversationChangedEvent"/>: read it (or the list) again.</summary>
    public const string ConversationChanged = "ConversationChanged";

    /// <summary><see cref="ReadAdvancedEvent"/>.</summary>
    public const string ReadAdvanced = "ReadAdvanced";

    /// <summary><see cref="TypingChangedEvent"/>.</summary>
    public const string TypingChanged = "TypingChanged";

    /// <summary><see cref="AccessRevokedEvent"/>: forget the conversation.</summary>
    public const string AccessRevoked = "AccessRevoked";

    /// <summary>No data. Events may have been missed: load what is newer.</summary>
    public const string ResyncRequested = "ResyncRequested";
}

public sealed record ConversationChangedEvent(long ConversationId, long Version);

public sealed record ReadAdvancedEvent(long ConversationId, ParticipantKind ReaderKind, long ThroughSeq);

public sealed record TypingChangedEvent(long ConversationId, bool IsTyping);

public sealed record AccessRevokedEvent(long ConversationId);
