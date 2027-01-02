using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using VibeCommerce.Module.Chat.Models;
using VibeCommerce.Module.Chat.Services;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Core.Services;

namespace VibeCommerce.Module.Chat.Realtime;

/// <summary>Sends an event to one connection of this host's hub.</summary>
public interface IChatPusher
{
    Task Send(string connectionId, string eventName, object payload);
}

/// <summary>
/// Turns a signal into events for the browsers connected to this host. The conversation, the message and the rights of
/// everybody concerned are read from the database at that moment, so somebody who lost a conversation a second ago gets
/// nothing more, whatever their connection had joined.
/// </summary>
public sealed class ChatDelivery(ChatConnections connections, IChatPusher pusher, IServiceScopeFactory scopes, ILogger<ChatDelivery> logger)
{
    /// <summary>A browser that does not take its events must not hold up the others.</summary>
    private static readonly TimeSpan SendTimeout = TimeSpan.FromSeconds(5);

    private readonly ChatConnections _connections = connections;
    private readonly IChatPusher _pusher = pusher;
    private readonly IServiceScopeFactory _scopes = scopes;
    private readonly ILogger<ChatDelivery> _logger = logger;

    public async Task Deliver(ChatSignal signal)
    {
        try
        {
            if (signal.Type == ChatSignalType.Access)
            {
                await EndConnections(signal.UserId);
                return;
            }

            var open = _connections.All;
            if (open.Count == 0)
            {
                return;
            }

            await using var scope = _scopes.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<VibeDbContext>();
            var conversation = await db.Set<Conversation>().AsNoTracking().FirstOrDefaultAsync(x => x.Id == signal.ConversationId);
            if (conversation == null)
            {
                return;
            }

            var access = scope.ServiceProvider.GetRequiredService<IChatAccess>();
            var near = open.Where(x => IsNear(x, conversation) || (x.Kind == ParticipantKind.Agent && signal.Type is ChatSignalType.Message or ChatSignalType.Conversation)
                || (signal.Type == ChatSignalType.Conversation && x.Kind == ParticipantKind.Agent && x.UserId == signal.UserId)).ToList();
            var people = await access.GetAll([.. near.Select(x => (x.UserId, x.Kind)).Distinct()]);
            var row = signal.Type == ChatSignalType.Message && near.Any(x => IsNear(x, conversation))
                ? await db.Set<ConversationMessage>().AsNoTracking().Where(x => x.ConversationId == conversation.Id && x.Seq == signal.Number).WithSender().FirstOrDefaultAsync()
                : null;
            var media = scope.ServiceProvider.GetRequiredService<IMediaService>();

            var sends = new List<Task>();
            foreach (var connection in near)
            {
                var person = people.GetValueOrDefault((connection.UserId, connection.Kind));
                var changed = new ConversationChangedEvent(conversation.Id, conversation.Version);
                if (person?.CanRead(conversation) != true)
                {
                    // Gone: had it open, or had it assigned until now.
                    if (connection.Leave(conversation.Id) || (signal.Type == ChatSignalType.Conversation && signal.UserId == connection.UserId && connection.Kind == ParticipantKind.Agent))
                    {
                        sends.Add(Push(connection, ChatEvents.AccessRevoked, new AccessRevokedEvent(conversation.Id)));
                    }

                    if (signal.Queue && person?.CanView == true)
                    {
                        sends.Add(Push(connection, ChatEvents.ConversationChanged, changed));
                    }

                    continue;
                }

                switch (signal.Type)
                {
                    case ChatSignalType.Message when IsNear(connection, conversation) && row != null:
                        sends.Add(Push(connection, ChatEvents.MessageReceived, row.For(connection.UserId, media)));
                        break;
                    case ChatSignalType.Message or ChatSignalType.Conversation:
                        sends.Add(Push(connection, ChatEvents.ConversationChanged, changed));
                        break;
                    case ChatSignalType.Read:
                        sends.Add(Push(connection, ChatEvents.ReadAdvanced, new ReadAdvancedEvent(conversation.Id, signal.Kind.Value, signal.Number)));
                        break;
                    case ChatSignalType.Typing when signal.Kind != connection.Kind:
                        sends.Add(Push(connection, ChatEvents.TypingChanged, new TypingChangedEvent(conversation.Id, signal.On)));
                        break;
                }
            }

            await Wait(sends);
        }
        catch (Exception ex)
        {
            // Saved is saved: the browsers find it with their next synchronisation.
            _logger.LogError(ex, "Could not deliver chat signal {Type} of conversation {ConversationId}", signal.Type, signal.ConversationId);
        }
    }

    /// <summary>Signals may have been lost: everybody loads what they miss.</summary>
    public Task RequestResync() => Wait([.. _connections.All.Select(x => Push(x, ChatEvents.ResyncRequested, null))]);

    /// <summary>The customer, the staff member in charge, and managers who have the conversation open.</summary>
    private static bool IsNear(ChatConnection connection, Conversation conversation) =>
        connection.UserId == (connection.Kind == ParticipantKind.Customer ? conversation.CustomerId : conversation.AssignedAgentId)
        || connection.HasJoined(conversation.Id);

    private async Task EndConnections(long? userId)
    {
        var concerned = _connections.All.Where(x => userId == null ? x.Kind == ParticipantKind.Agent : x.UserId == userId).ToList();
        if (userId == null && concerned.Count > 0)
        {
            await using var scope = _scopes.CreateAsyncScope();
            var still = await scope.ServiceProvider.GetRequiredService<IChatAccess>().GetAll([.. concerned.Select(x => (x.UserId, x.Kind)).Distinct()]);
            concerned = [.. concerned.Where(x => !still.ContainsKey((x.UserId, x.Kind)))];
        }

        foreach (var connection in concerned)
        {
            connection.Abort();
        }
    }

    private async Task Push(ChatConnection connection, string eventName, object payload)
    {
        try
        {
            await _pusher.Send(connection.Id, eventName, payload);
        }
        catch (Exception ex)
        {
            _logger.LogDebug(ex, "Could not send {Event} to a chat connection", eventName);
        }
    }

    private async Task Wait(List<Task> sends)
    {
        if (sends.Count > 0 && await Task.WhenAny(Task.WhenAll(sends), Task.Delay(SendTimeout)) is { IsCompleted: true } && !sends.TrueForAll(x => x.IsCompleted))
        {
            _logger.LogWarning("A chat connection takes its events slowly");
        }
    }
}
