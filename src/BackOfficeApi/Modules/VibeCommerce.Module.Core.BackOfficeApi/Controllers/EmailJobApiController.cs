using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Infrastructure.Web.SmartTable;
using VibeCommerce.Module.Core.BackOffice.Security;
using VibeCommerce.Module.Core.BackOffice.Services;
using VibeCommerce.Module.Core.BackOffice.ViewModels;

namespace VibeCommerce.Module.Core.BackOfficeApi.Controllers;

/// <summary>The email log: what the store sent or is about to send. Addresses are masked and the content is never returned.</summary>
[Area("Core")]
[RequirePermission(Permissions.MailView)]
[Route("api/email-jobs")]
public class EmailJobApiController(IEmailJobAdminService emailJobService) : Controller
{
    private readonly IEmailJobAdminService _emailJobService = emailJobService;

    /// <summary>Lists the emails.</summary>
    [HttpPost("grid")]
    [ProducesResponseType<SmartTableResult<EmailJobItem>>(StatusCodes.Status200OK)]
    public IActionResult Grid([FromBody] SmartTableParam param) => Json(_emailJobService.GetGrid(param));

    /// <summary>How many emails wait, and whether the sending worker runs.</summary>
    [HttpGet("summary")]
    [ProducesResponseType<EmailQueueSummary>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Summary() => Json(await _emailJobService.GetSummary());

    /// <summary>Gets an email with its attempts and what staff did with it.</summary>
    [HttpGet("{id:long}")]
    [ProducesResponseType<EmailJobDetail>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Get(long id) => await _emailJobService.Get(id) is { } job ? Json(job) : NotFound();

    /// <summary>Gives a failed email one more attempt. Not for invitations and password resets.</summary>
    /// <remarks>Needs a reason and a request id; the same request id with the same content gets the same answer, with other content 409.</remarks>
    [RequirePermission(Permissions.MailManage)]
    [HttpPost("{id:long}/retry")]
    [ProducesResponseType<EmailJobActionResult>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Retry(long id, [FromBody] EmailJobActionForm model) => this.ToActionResult(await _emailJobService.Retry(id, model), Json);

    /// <summary>Cancels an email that still waits.</summary>
    /// <remarks>409 when it is being sent or is finished already.</remarks>
    [RequirePermission(Permissions.MailManage)]
    [HttpPost("{id:long}/cancel")]
    [ProducesResponseType<EmailJobActionResult>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Cancel(long id, [FromBody] EmailJobActionForm model) => this.ToActionResult(await _emailJobService.Cancel(id, model), Json);

    /// <summary>Settles an email whose result is unknown: the mail server took it, or it did not.</summary>
    /// <remarks>Needs the evidence, for example what the mail server's own log says. Marked as failed, it can be retried.</remarks>
    [RequirePermission(Permissions.MailManage)]
    [HttpPost("{id:long}/reconcile")]
    [ProducesResponseType<EmailJobActionResult>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Reconcile(long id, [FromBody] EmailJobReconcileForm model) => this.ToActionResult(await _emailJobService.Reconcile(id, model), Json);

    /// <summary>Sends an email the mail server already took once more. The answer holds the id of the new email.</summary>
    /// <remarks>Not for invitations and password resets; refused while an earlier copy still waits.</remarks>
    [RequirePermission(Permissions.MailManage)]
    [HttpPost("{id:long}/resend")]
    [ProducesResponseType<EmailJobActionResult>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Resend(long id, [FromBody] EmailJobActionForm model) => this.ToActionResult(await _emailJobService.Resend(id, model), Json);
}
