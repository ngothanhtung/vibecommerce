using System;
using System.Threading.RateLimiting;

namespace VibeCommerce.Module.Chat.Services;

/// <summary>
/// Limits of the chat, shared by the HTTP API and the hub of a host (kept in its memory). The limit is part of the key, so a
/// changed setting counts from the next message on.
/// </summary>
public sealed class ChatRateLimiter : IDisposable
{
    private readonly record struct Key(string What, string Who, int Permits, int Seconds);

    private readonly PartitionedRateLimiter<Key> _limiter = PartitionedRateLimiter.Create<Key, Key>(key =>
        RateLimitPartition.GetSlidingWindowLimiter(key, k => new SlidingWindowRateLimiterOptions
        {
            PermitLimit = k.Permits,
            Window = TimeSpan.FromSeconds(k.Seconds),
            SegmentsPerWindow = k.Seconds > 1 ? 6 : 1
        }));

    public bool Message(long userId, int perMinute) => Take(new Key("message", userId.ToString(System.Globalization.CultureInfo.InvariantCulture), perMinute, 60));

    public bool NewConversation(string ip, int perMinute) => Take(new Key("conversation", ip ?? "unknown", perMinute, 60));

    /// <summary>"Is typing" and "stopped typing" count apart, so that a stop right after a start still arrives.</summary>
    public bool Typing(long userId, long conversationId, bool isTyping) => Take(new Key(isTyping ? "typing" : "stopped", $"{userId}:{conversationId}", 1, 1));

    public void Dispose() => _limiter.Dispose();

    private bool Take(Key key)
    {
        using var lease = _limiter.AttemptAcquire(key);
        return lease.IsAcquired;
    }
}
