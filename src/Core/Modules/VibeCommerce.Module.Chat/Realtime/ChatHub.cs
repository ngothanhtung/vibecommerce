using System;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.Routing;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using VibeCommerce.Infrastructure;
using VibeCommerce.Infrastructure.Json;
using VibeCommerce.Module.Chat.Models;
using VibeCommerce.Module.Chat.Services;

namespace VibeCommerce.Module.Chat.Realtime;

/// <summary>
/// The live connection of a browser. MVC filters do not run for hubs, so <see cref="ChatHubEndpoint"/> checks who connects, and
/// every call goes through <see cref="IChatService"/>, which checks again what they may do. A refused call fails with a
/// <see cref="HubException"/> whose message is "code: sentence" (<see cref="ChatErrors"/>).
/// </summary>
public abstract class ChatHub(ChatConnections connections, IChatService chat) : Hub
{
    private readonly ChatConnections _connections = connections;
    private readonly IChatService _chat = chat;

    protected abstract ParticipantKind Kind { get; }

    private long UserId => ChatHubEndpoint.UserOf(Context.GetHttpContext());

    public override Task OnConnectedAsync()
    {
        _connections.Add(new ChatConnection(Context.ConnectionId, UserId, Kind, Context.Abort));
        return base.OnConnectedAsync();
    }

    public override Task OnDisconnectedAsync(Exception exception)
    {
        _connections.Remove(Context.ConnectionId);
        return base.OnDisconnectedAsync(exception);
    }

    /// <summary>Follow a conversation that is on screen.</summary>
    public async Task<ChatJoinVm> JoinConversation(long conversationId)
    {
        // First the address, then the check: a message sent in between is delivered (and checked) rather than missed.
        var connection = _connections.Find(Context.ConnectionId);
        connection?.Join(conversationId);
        var joined = await _chat.Join(UserId, Kind, conversationId);
        if (!joined.Success)
        {
            connection?.Leave(conversationId);
        }

        return Answer(joined);
    }

    public Task LeaveConversation(long conversationId)
    {
        _connections.Find(Context.ConnectionId)?.Leave(conversationId);
        return Task.CompletedTask;
    }

    public async Task<ChatMessageVm> SendMessage(long conversationId, SendMessageInput input) => Answer(await _chat.Send(UserId, Kind, conversationId, input));

    public async Task<ChatReadVm> MarkRead(long conversationId, long throughSeq) => Answer(await _chat.MarkRead(UserId, Kind, conversationId, throughSeq));

    public async Task Typing(long conversationId, bool isTyping)
    {
        var result = await _chat.SetTyping(UserId, Kind, conversationId, isTyping);
        if (!result.Success)
        {
            throw Refusal(result.Error);
        }
    }

    private static T Answer<T>(Result<T> result) => result.Success ? result.Value : throw Refusal(result.Error);

    private static HubException Refusal(string code) => new($"{code}: {ChatErrors.MessageOf(code)}");
}

/// <summary>Whether a request may open the hub, answered by the host: who it is, or why not.</summary>
public readonly record struct ChatVisitor(long? UserId, int Status, string Code)
{
    public static ChatVisitor Of(long userId) => new(userId, 0, null);

    public static ChatVisitor Refused(int status, string code) => new(null, status, code);
}

public static class ChatHubEndpoint
{
    public const string Path = "/api/chat/hub";

    private const string UserItem = "vibe:chat-user";

    public static long UserOf(HttpContext context) => context?.Items[UserItem] is long id ? id : 0;

    /// <summary>
    /// Registers the hub of this host with its connections, its listener and its delivery. Hosts without a hub only save and
    /// signal.
    /// </summary>
    public static IServiceCollection AddChatHub<THub>(this IServiceCollection services) where THub : ChatHub
    {
        services.AddSignalR(options => options.EnableDetailedErrors = false)
            .AddJsonProtocol(options => VibeJson.ConfigureWeb(options.PayloadSerializerOptions));
        services.AddSingleton<ChatConnections>();
        services.AddSingleton<ChatDelivery>();
        services.AddSingleton<IChatPusher, HubPusher<THub>>();
        services.AddHostedService<ChatSignalListener>();
        return services;
    }

    /// <summary>
    /// Maps the hub behind the checks MVC filters make for controllers: the switch, the page's origin, and
    /// <paramref name="identify"/> (which account, of the right type). WebSockets only: one request carries the whole
    /// connection, so there is nothing to keep together across requests; without them the browser uses the HTTP API.
    /// </summary>
    /// <param name="siteSetting">Setting with the address of the site whose pages may connect, next to the host itself.</param>
    public static void MapChatHub<THub>(this IEndpointRouteBuilder endpoints, string siteSetting, Func<HttpContext, Task<ChatVisitor>> identify) where THub : ChatHub =>
        endpoints.MapHub<THub>(Path, options =>
            {
                options.Transports = HttpTransportType.WebSockets;
                // A sign-in that ends takes its connection along; the browser connects again with the current one.
                options.CloseOnAuthenticationExpiration = true;
            })
            .Add(endpoint =>
            {
                var next = endpoint.RequestDelegate;
                endpoint.RequestDelegate = async context =>
                {
                    var visitor = await Check(context, siteSetting, identify);
                    if (visitor.UserId is not { } userId)
                    {
                        context.Response.StatusCode = visitor.Status;
                        await context.Response.WriteAsJsonAsync(new ChatProblem(ChatErrors.MessageOf(visitor.Code), visitor.Code), VibeJson.Web);
                        return;
                    }

                    context.Items[UserItem] = userId;
                    await next(context);
                };
            });

    private static async Task<ChatVisitor> Check(HttpContext context, string siteSetting, Func<HttpContext, Task<ChatVisitor>> identify)
    {
        var configuration = context.RequestServices.GetRequiredService<IConfiguration>();
        if (!ChatSettings.Read(configuration).Enabled)
        {
            return ChatVisitor.Refused(StatusCodes.Status403Forbidden, ChatErrors.Disabled);
        }

        // Browsers always name the page's origin when opening a WebSocket, and the same-origin policy does not cover it.
        return context.Request.Headers.Origin.Count > 0 && IsOwnOrigin(context.Request, configuration[siteSetting])
            ? await identify(context)
            : ChatVisitor.Refused(StatusCodes.Status403Forbidden, ChatErrors.Forbidden);
    }

    /// <summary>The request comes from a page of this host or of <paramref name="site"/>; a request that names no origin is not from another page.</summary>
    public static bool IsOwnOrigin(HttpRequest request, string site)
    {
        var origin = request.Headers.Origin.ToString();
        return origin.Length == 0 || string.Equals(origin, $"{request.Scheme}://{request.Host}", StringComparison.OrdinalIgnoreCase)
            || (Uri.TryCreate(site, UriKind.Absolute, out var own) && string.Equals(origin, own.GetLeftPart(UriPartial.Authority), StringComparison.OrdinalIgnoreCase));
    }

    private sealed class HubPusher<THub>(IHubContext<THub> hub) : IChatPusher where THub : ChatHub
    {
        private readonly IHubContext<THub> _hub = hub;

        public Task Send(string connectionId, string eventName, object payload) => payload == null
            ? _hub.Clients.Client(connectionId).SendAsync(eventName)
            : _hub.Clients.Client(connectionId).SendAsync(eventName, payload);
    }
}
