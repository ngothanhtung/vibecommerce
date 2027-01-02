using System.Security.Claims;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Chat.BackOffice.Services;
using VibeCommerce.Module.Chat.BackOffice.ViewModels;
using VibeCommerce.Module.Chat.Models;
using VibeCommerce.Module.Chat.Security;
using VibeCommerce.Module.Chat.Services;

namespace VibeCommerce.Module.Chat.BackOfficeApi.Controllers;

/// <summary>
/// Live chat for staff. Messages arrive by the hub at /api/chat/hub; this API loads what was said before, changes who is in
/// charge and the status, and sends when the live connection is down. Refusals are { error, code } with a chat-… code.
/// </summary>
/// <remarks>Changes are written to the audit log by the service; messages, notes and reading marks are not.</remarks>
[Area("Chat")]
[RequirePermission(SupportPermissions.View, SupportPermissions.Handle)]
[NoApiKeys]
[SkipAuditLog]
[Route("api/chat")]
public class ChatApiController(IChatAgentService agentService, IChatService chatService) : Controller
{
    private readonly IChatAgentService _agentService = agentService;
    private readonly IChatService _chatService = chatService;

    private long UserId => long.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!, System.Globalization.CultureInfo.InvariantCulture);

    /// <summary>Lists conversations, the one with the newest message first.</summary>
    /// <remarks>scope: waiting (any support permission; number, times and status only), mine (support.handle) or all (support.manage).</remarks>
    [HttpGet("conversations")]
    [ProducesResponseType<ConversationList>(StatusCodes.Status200OK)]
    public async Task<IActionResult> List(ConversationScope scope, ConversationStatus? status, string cursor, int? limit) =>
        Answer(await _agentService.GetList(UserId, scope, status, cursor, limit));

    /// <summary>Gets a conversation: customer, who is in charge, status and how far it was read.</summary>
    [HttpGet("conversations/{id:long}")]
    [ProducesResponseType<ConversationDetail>(StatusCodes.Status200OK)]
    [ProducesResponseType<ChatProblem>(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Get(long id) => Answer(await _agentService.Get(UserId, id));

    /// <summary>Reads messages: the newest page, or the one before or after a message number.</summary>
    /// <remarks>beforeSeq and afterSeq exclude the number itself and cannot be used together. Always oldest first; limit is 30, at most 100.</remarks>
    [HttpGet("conversations/{id:long}/messages")]
    [ProducesResponseType<ChatMessagePage>(StatusCodes.Status200OK)]
    [ProducesResponseType<ChatProblem>(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Messages(long id, long? beforeSeq, long? afterSeq, int? limit) =>
        Answer(await _chatService.GetMessages(UserId, ParticipantKind.Agent, id, beforeSeq, afterSeq, limit));

    /// <summary>Answers the customer. Only for whoever is in charge; the same clientMessageId is sent once.</summary>
    [RequirePermission(SupportPermissions.Handle)]
    [HttpPost("conversations/{id:long}/messages")]
    [ProducesResponseType<ChatMessageVm>(StatusCodes.Status200OK)]
    [ProducesResponseType<ChatProblem>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ChatProblem>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ChatProblem>(StatusCodes.Status429TooManyRequests)]
    public async Task<IActionResult> Send(long id, [FromBody] SendMessageInput model) => Answer(await _chatService.Send(UserId, ParticipantKind.Agent, id, model));

    /// <summary>Marks the customer's messages as read up to a message number.</summary>
    [RequirePermission(SupportPermissions.Handle)]
    [HttpPost("conversations/{id:long}/read")]
    [ProducesResponseType<ChatReadVm>(StatusCodes.Status200OK)]
    [ProducesResponseType<ChatProblem>(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Read(long id, [FromBody] MarkReadInput model) =>
        Answer(model == null ? Result.Fail<ChatReadVm>(ChatErrors.InvalidRequest) : await _chatService.MarkRead(UserId, ParticipantKind.Agent, id, model.ThroughSeq));

    /// <summary>Takes a waiting conversation.</summary>
    /// <remarks>409 chat-already-assigned when a colleague was faster, 409 chat-stale-version when it changed since it was read.</remarks>
    [RequirePermission(SupportPermissions.Handle)]
    [HttpPost("conversations/{id:long}/claim")]
    [ProducesResponseType<ConversationListItem>(StatusCodes.Status200OK)]
    [ProducesResponseType<ChatProblem>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ChatProblem>(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Claim(long id, [FromBody] ClaimConversationForm model) => Answer(await _agentService.Claim(UserId, id, model));

    /// <summary>Lists the staff who can take conversations.</summary>
    [RequirePermission(SupportPermissions.Handle, SupportPermissions.Manage)]
    [HttpGet("agents")]
    [ProducesResponseType<ChatAgentOption[]>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Agents() => Answer(await _agentService.GetAgents(UserId));

    /// <summary>Hands a conversation to a colleague, or assigns it (managers).</summary>
    [RequirePermission(SupportPermissions.Handle, SupportPermissions.Manage)]
    [HttpPost("conversations/{id:long}/transfer")]
    [ProducesResponseType<ConversationListItem>(StatusCodes.Status200OK)]
    [ProducesResponseType<ChatProblem>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ChatProblem>(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Transfer(long id, [FromBody] TransferConversationForm model) => Answer(await _agentService.Transfer(UserId, id, model));

    /// <summary>Changes the status: waiting for the customer, resolved, closed, or reopened (managers).</summary>
    [RequirePermission(SupportPermissions.Handle, SupportPermissions.Manage)]
    [HttpPost("conversations/{id:long}/status")]
    [ProducesResponseType<ConversationListItem>(StatusCodes.Status200OK)]
    [ProducesResponseType<ChatProblem>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ChatProblem>(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Status(long id, [FromBody] ConversationStatusForm model) => Answer(await _agentService.ChangeStatus(UserId, id, model));

    /// <summary>Reads the internal notes, newest page first.</summary>
    [RequirePermission(SupportPermissions.Handle, SupportPermissions.Manage)]
    [HttpGet("conversations/{id:long}/notes")]
    [ProducesResponseType<ConversationNotePage>(StatusCodes.Status200OK)]
    [ProducesResponseType<ChatProblem>(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Notes(long id, long? beforeId, int? limit) => Answer(await _agentService.GetNotes(UserId, id, beforeId, limit));

    /// <summary>Writes an internal note. The customer never sees it, nor that there is one.</summary>
    [RequirePermission(SupportPermissions.Handle, SupportPermissions.Manage)]
    [HttpPost("conversations/{id:long}/notes")]
    [ProducesResponseType<ConversationNoteVm>(StatusCodes.Status200OK)]
    [ProducesResponseType<ChatProblem>(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> AddNote(long id, [FromBody] ConversationNoteForm model) => Answer(await _agentService.AddNote(UserId, id, model));

    private IActionResult Answer<T>(Result<T> result) => this.ToChatResult(result, x => Json(x));
}
