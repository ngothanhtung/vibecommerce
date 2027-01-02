using System.Collections.Generic;
using Microsoft.AspNetCore.Http;
using VibeCommerce.Infrastructure;

namespace VibeCommerce.Module.Chat.Services;

/// <summary>Codes chat services fail with (<see cref="Result.Error"/>), and how the HTTP API and the hubs say them.</summary>
public static class ChatErrors
{
    public const string Disabled = "chat-disabled";
    public const string NotFound = "chat-not-found";
    public const string Forbidden = "chat-forbidden";
    public const string InvalidMessage = "chat-invalid-message";
    public const string InvalidRequest = "chat-invalid-request";
    public const string CardUnavailable = "chat-card-unavailable";
    public const string IdempotencyConflict = "chat-idempotency-conflict";
    public const string AlreadyAssigned = "chat-already-assigned";
    public const string StaleVersion = "chat-stale-version";
    public const string InvalidTransition = "chat-invalid-transition";
    public const string AgentUnavailable = "chat-agent-unavailable";
    public const string Closed = "chat-closed";
    public const string RateLimited = "chat-rate-limited";

    /// <summary>The same codes as the filters that guard controllers (ApiKeyFilter, AccountAudienceFilter).</summary>
    public const string ApiKeyNotAllowed = "api-key-not-allowed";
    public const string AccountNotAllowed = Infrastructure.Web.AccountAudienceFilter.NotAllowedCode;

    private static readonly Dictionary<string, (int Status, string Message)> Known = new()
    {
        [Disabled] = (StatusCodes.Status403Forbidden, "Live chat is turned off."),
        [NotFound] = (StatusCodes.Status404NotFound, "This conversation does not exist or is not open to you."),
        [Forbidden] = (StatusCodes.Status403Forbidden, "You cannot do this in this conversation."),
        [InvalidMessage] = (StatusCodes.Status400BadRequest, "Write a message of at most 4,000 characters."),
        [InvalidRequest] = (StatusCodes.Status400BadRequest, "The chat request is not valid."),
        [CardUnavailable] = (StatusCodes.Status400BadRequest, "This product or order cannot be attached to a message."),
        [IdempotencyConflict] = (StatusCodes.Status409Conflict, "This request was already used for another message."),
        [AlreadyAssigned] = (StatusCodes.Status409Conflict, "Somebody else has already taken this conversation."),
        [StaleVersion] = (StatusCodes.Status409Conflict, "The conversation changed in the meantime. Look at it again before you go on."),
        [InvalidTransition] = (StatusCodes.Status409Conflict, "The conversation cannot be given this status now."),
        [AgentUnavailable] = (StatusCodes.Status400BadRequest, "This staff member cannot take conversations."),
        [Closed] = (StatusCodes.Status409Conflict, "This conversation is closed."),
        [RateLimited] = (StatusCodes.Status429TooManyRequests, "Too many messages in a short time. Wait a moment and try again."),
        [ApiKeyNotAllowed] = (StatusCodes.Status403Forbidden, "API keys cannot be used here."),
        [AccountNotAllowed] = (StatusCodes.Status403Forbidden, "This account cannot use this endpoint.")
    };

    public static int StatusOf(string code) => Known.TryGetValue(code, out var known) ? known.Status : StatusCodes.Status400BadRequest;

    /// <summary>English sentence; the shop and the admin app have its translations.</summary>
    public static string MessageOf(string code) => Known.TryGetValue(code, out var known) ? known.Message : code;
}

/// <summary>Body of every refused chat request.</summary>
public sealed record ChatProblem(string Error, string Code);
