using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Module.Core.BackOffice.Security;
using VibeCommerce.Module.Core.BackOffice.Services;
using VibeCommerce.Module.Core.BackOffice.ViewModels;

namespace VibeCommerce.Module.Core.BackOfficeApi.Controllers;

/// <summary>Outgoing mail server (SMTP) of the store.</summary>
[Area("Core")]
[RequirePermission(Permissions.SystemSettingsManage)]
[Route("api/email-settings")]
public class EmailSettingsApiController(IEmailSettingsAdminService emailSettingsService) : Controller
{
    private readonly IEmailSettingsAdminService _emailSettingsService = emailSettingsService;

    /// <summary>Gets the outgoing mail settings; the password is never returned.</summary>
    [HttpGet]
    [ProducesResponseType<EmailSettingsVm>(StatusCodes.Status200OK)]
    public IActionResult Get() => Json(_emailSettingsService.Get());

    /// <summary>Saves the outgoing mail settings. The password is needed again when the server or user name changes.</summary>
    [RequirePermission(Permissions.SystemSettingsManage)]
    [HttpPut]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Put([FromBody] EmailSettingsForm model) => this.ToActionResult(await _emailSettingsService.Save(model), NoContent);

    /// <summary>Gets how the store sends: which emails customers get, how fast, and which go through the queue.</summary>
    [HttpGet("sending")]
    [ProducesResponseType<EmailSendingVm>(StatusCodes.Status200OK)]
    public IActionResult GetSending() => Json(_emailSettingsService.GetSending());

    /// <summary>Saves which emails are sent, how fast, and which go through the queue.</summary>
    [RequirePermission(Permissions.SystemSettingsManage)]
    [HttpPut("sending")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> PutSending([FromBody] EmailSendingForm model) => this.ToActionResult(await _emailSettingsService.SaveSending(model), NoContent);

    /// <summary>Sends a test email with the settings in the form.</summary>
    [RequirePermission(Permissions.SystemSettingsManage)]
    [HttpPost("test")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Test([FromBody] EmailTestForm model) => this.ToActionResult(await _emailSettingsService.SendTest(model?.Email), NoContent);
}
