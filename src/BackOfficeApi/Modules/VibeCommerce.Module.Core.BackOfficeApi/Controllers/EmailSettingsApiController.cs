using System.Threading.Tasks;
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

    [HttpGet]
    public IActionResult Get() => Json(_emailSettingsService.Get());

    [RequirePermission(Permissions.SystemSettingsManage)]
    [HttpPut]
    public async Task<IActionResult> Put([FromBody] EmailSettingsForm model) => this.ToActionResult(await _emailSettingsService.Save(model), NoContent);

    [RequirePermission(Permissions.SystemSettingsManage)]
    [HttpPost("test")]
    public async Task<IActionResult> Test([FromBody] EmailTestForm model) => this.ToActionResult(await _emailSettingsService.SendTest(model?.Email), NoContent);
}
