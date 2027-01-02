using System;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Localization;
using VibeCommerce.Infrastructure;
using VibeCommerce.Module.Chat.FrontStore.Services;
using VibeCommerce.Module.Chat.Models;
using VibeCommerce.Module.Chat.Realtime;
using VibeCommerce.Module.Chat.Services;
using VibeCommerce.Module.Core.Extensions;

namespace VibeCommerce.Module.Chat.FrontStoreWeb.Controllers;

/// <summary>
/// Live chat of the shopper in this browser, signed in or not. Messages arrive by the hub at /api/chat/hub; this API loads what
/// was said before and sends when the live connection is down. Refusals are { error, code }.
/// </summary>
[Area("Chat")]
[Route("api/chat")]
[OwnPagesOnly]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public class ChatApiController(ICustomerChatService customerChat, IChatService chatService, IWorkContext workContext, IStringLocalizerFactory localizerFactory) : Controller
{
    private readonly ICustomerChatService _customerChat = customerChat;
    private readonly IChatService _chatService = chatService;
    private readonly IWorkContext _workContext = workContext;
    private readonly IStringLocalizer _localizer = localizerFactory.Create(null);

    /// <summary>Whether there is something to read, without making a guest of a visitor who has never written.</summary>
    [HttpGet("summary")]
    public async Task<IActionResult> Summary() => Answer(await _customerChat.GetSummary((await _workContext.FindCurrentUser())?.Id));

    [HttpGet("conversations")]
    public Task<IActionResult> List(string cursor, int? limit) => ForCustomer(id => _customerChat.GetList(id, cursor, limit));

    /// <summary>Starts a conversation; the first message of a visitor without an account makes them a guest.</summary>
    [HttpPost("conversations")]
    public async Task<IActionResult> Start([FromBody] StartConversationInput model)
    {
        // Everything that can be refused comes first: no guest accounts for nothing.
        if (_chatService.CheckStart(model, HttpContext.Connection.RemoteIpAddress?.ToString()) is { } refused)
        {
            return Answer(Result.Fail<object>(refused));
        }

        var started = await _customerChat.Start((await _workContext.GetCurrentUser()).Id, model);
        return this.ToChatResult(started, x => StatusCode(x.IsNew ? StatusCodes.Status201Created : StatusCodes.Status200OK, x.Started), Translate);
    }

    [HttpGet("conversations/{id:long}")]
    public Task<IActionResult> Get(long id) => ForCustomer(me => _customerChat.Get(me, id));

    [HttpGet("conversations/{id:long}/messages")]
    public Task<IActionResult> Messages(long id, long? beforeSeq, long? afterSeq, int? limit) =>
        ForCustomer(me => _chatService.GetMessages(me, ParticipantKind.Customer, id, beforeSeq, afterSeq, limit));

    [HttpPost("conversations/{id:long}/messages")]
    public Task<IActionResult> Send(long id, [FromBody] SendMessageInput model) => ForCustomer(me => _chatService.Send(me, ParticipantKind.Customer, id, model));

    [HttpPost("conversations/{id:long}/read")]
    public Task<IActionResult> Read(long id, [FromBody] MarkReadInput model) =>
        ForCustomer(me => _chatService.MarkRead(me, ParticipantKind.Customer, id, model?.ThroughSeq ?? -1));

    /// <summary>For shoppers who exist already; anybody else has no conversation, so there is nothing to find.</summary>
    private async Task<IActionResult> ForCustomer<T>(Func<long, Task<Result<T>>> action) =>
        Answer(await _workContext.FindCurrentUser() is { } user ? await action(user.Id) : Result.Fail<T>(_customerChat.IsEnabled ? ChatErrors.NotFound : ChatErrors.Disabled));

    private IActionResult Answer<T>(Result<T> result) => this.ToChatResult(result, x => Json(x), Translate);

    private string Translate(string message) => _localizer[message];
}

/// <summary>
/// Refuses changes coming from another site's page. The antiforgery check of this host covers signed-in accounts only, and a
/// guest is known by a cookie as well.
/// </summary>
[AttributeUsage(AttributeTargets.Class)]
public sealed class OwnPagesOnlyAttribute : Attribute, IAuthorizationFilter
{
    public void OnAuthorization(AuthorizationFilterContext context)
    {
        var http = context.HttpContext;
        if (!HttpMethods.IsGet(http.Request.Method) && !ChatHubEndpoint.IsOwnOrigin(http.Request, http.RequestServices.GetRequiredService<IConfiguration>()["FrontStore:BaseUrl"]))
        {
            context.Result = new ObjectResult(new ChatProblem(ChatErrors.MessageOf(ChatErrors.Forbidden), ChatErrors.Forbidden)) { StatusCode = StatusCodes.Status403Forbidden };
        }
    }
}
