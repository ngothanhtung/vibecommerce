using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using VibeCommerce.Module.Chat.Models;

namespace VibeCommerce.Module.Chat.Realtime;

/// <summary>An open browser connection of this host and the conversations it has on screen.</summary>
public sealed class ChatConnection(string id, long userId, ParticipantKind kind, Action abort)
{
    private readonly ConcurrentDictionary<long, byte> _joined = new();

    public string Id { get; } = id;

    public long UserId { get; } = userId;

    public ParticipantKind Kind { get; } = kind;

    public bool HasJoined(long conversationId) => _joined.ContainsKey(conversationId);

    public void Join(long conversationId) => _joined[conversationId] = 0;

    /// <summary>True when it had joined.</summary>
    public bool Leave(long conversationId) => _joined.TryRemove(conversationId, out _);

    public void Abort() => abort();
}

/// <summary>
/// The open connections of this host. An address book, not a permission: who gets what is decided per delivery
/// (<see cref="ChatDelivery"/>).
/// </summary>
public sealed class ChatConnections
{
    private readonly ConcurrentDictionary<string, ChatConnection> _connections = new();

    public IReadOnlyCollection<ChatConnection> All => [.. _connections.Values];

    public void Add(ChatConnection connection) => _connections[connection.Id] = connection;

    public void Remove(string connectionId) => _connections.TryRemove(connectionId, out _);

    public ChatConnection Find(string connectionId) => _connections.GetValueOrDefault(connectionId);

    public void AbortAll()
    {
        foreach (var connection in _connections.Values.ToList())
        {
            connection.Abort();
        }
    }
}
