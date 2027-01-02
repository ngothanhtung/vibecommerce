using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Module.Core.BackOffice.Security;
using VibeCommerce.Module.Core.BackOffice.Services;
using VibeCommerce.Module.Core.BackOffice.ViewModels;

namespace VibeCommerce.Module.Core.BackOfficeApi.Controllers;

/// <summary>Setup wizard of a new store (see <see cref="ISetupAdminService"/>).</summary>
[Area("Core")]
[RequirePermission(Permissions.SystemSettingsManage)]
[NoApiKeys]
[Route("api/setup")]
public class SetupApiController(ISetupAdminService setupService) : Controller
{
    private readonly ISetupAdminService _setupService = setupService;

    /// <summary>Gets the state of the first-run setup wizard.</summary>
    [HttpGet]
    [ProducesResponseType<SetupState>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get() => Json(await _setupService.GetState());

    /// <summary>Sets the store's time zone.</summary>
    [RequirePermission(Permissions.SystemSettingsManage)]
    [HttpPut("time-zone")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> TimeZone([FromBody] SetupTimeZoneForm model) => this.ToActionResult(await _setupService.SaveTimeZone(model), NoContent);

    /// <summary>Sets the currency the store charges in and its decimals.</summary>
    [RequirePermission(Permissions.SystemSettingsManage)]
    [HttpPut("currency")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Currency([FromBody] SetupCurrencyForm model) => this.ToActionResult(await _setupService.SaveCurrency(model), NoContent);

    /// <summary>Ends the first-run setup.</summary>
    [RequirePermission(Permissions.SystemSettingsManage)]
    [HttpPost("complete")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Complete()
    {
        await _setupService.Complete();
        return NoContent();
    }
}
