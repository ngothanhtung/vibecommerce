using System.Text.Json;
using System.Text.Json.Serialization;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using VibeCommerce.Module.Chat.Models;
using VibeCommerce.Module.Core.Data;

namespace VibeCommerce.Module.Chat.Realtime;

public enum ChatSignalType
{
    Message = 1,
    Conversation = 2,
    Read = 3,
    Typing = 4,

    /// <summary>An account's rights or sessions changed: its connections end.</summary>
    Access = 5
}

/// <summary>
/// What one host tells the others through PostgreSQL (channel <see cref="ChatSignals.Channel"/>): that something happened and
/// where, never what was written. Whoever receives it reads the rest from the database, for the people allowed to see it then.
/// </summary>
/// <param name="Number">Message: its number. Conversation: its version. Read: how far.</param>
/// <param name="Queue">The conversation waits for staff, or did until this change: the waiting list moved.</param>
/// <param name="UserId">Conversation: the staff member who had it before. Access: the account (null = all staff).</param>
public sealed record ChatSignal(
    [property: JsonPropertyName("t")] ChatSignalType Type,
    [property: JsonPropertyName("c")] long ConversationId = 0,
    [property: JsonPropertyName("n")] long Number = 0,
    [property: JsonPropertyName("q")] bool Queue = false,
    [property: JsonPropertyName("u")] long? UserId = null,
    [property: JsonPropertyName("k")] ParticipantKind? Kind = null,
    [property: JsonPropertyName("on")] bool On = false)
{
    public static ChatSignal ForMessage(Conversation conversation) =>
        new(ChatSignalType.Message, conversation.Id, conversation.LastSeq, conversation.Status == ConversationStatus.Waiting);

    /// <param name="previousAgentId">Who had it before this change (null = nobody, so it was waiting).</param>
    public static ChatSignal ForConversation(Conversation conversation, long? previousAgentId) =>
        new(ChatSignalType.Conversation, conversation.Id, conversation.Version, conversation.Status == ConversationStatus.Waiting || previousAgentId == null, previousAgentId);

    public static ChatSignal ForRead(long conversationId, ParticipantKind reader, long throughSeq) => new(ChatSignalType.Read, conversationId, throughSeq, Kind: reader);

    public static ChatSignal ForTyping(long conversationId, ParticipantKind writer, bool isTyping) => new(ChatSignalType.Typing, conversationId, Kind: writer, On: isTyping);

    public static ChatSignal ForAccess(long? userId) => new(ChatSignalType.Access, UserId: userId);
}

public static class ChatSignals
{
    public const string Channel = "vibe_chat";

    private static readonly JsonSerializerOptions Options = new() { DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingDefault };

    /// <summary>Inside a transaction PostgreSQL sends it with the commit, and not at all after a rollback.</summary>
    public static Task Send(VibeDbContext db, ChatSignal signal) =>
        db.Database.ExecuteSqlAsync($"SELECT pg_notify({Channel}, {JsonSerializer.Serialize(signal, Options)})");

    /// <summary>Null when it is not one of ours.</summary>
    public static ChatSignal Read(string payload)
    {
        try
        {
            return JsonSerializer.Deserialize<ChatSignal>(payload, Options);
        }
        catch (JsonException)
        {
            return null;
        }
    }
}
