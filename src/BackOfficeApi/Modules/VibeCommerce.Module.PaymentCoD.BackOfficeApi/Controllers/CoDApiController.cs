using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using System.Threading.Tasks;
using VibeCommerce.Module.PaymentCoD.Models;
using VibeCommerce.Module.Payments.BackOffice.Services;
using VibeCommerce.Module.Payments.Models;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.BackOffice.Security;

namespace VibeCommerce.Module.PaymentCoD.BackOfficeApi.Controllers;

[RequirePermission(Permissions.StoreSettingsManage)]
[Area("PaymentCoD")]
[Route("api/cod")]
public class CoDApiController(IPaymentProviderAdminService paymentProviderService) : Controller
{
    private readonly IPaymentProviderAdminService _paymentProviderService = paymentProviderService;

    /// <summary>Gets the cash on delivery settings.</summary>
    [HttpGet("config")]
    [ProducesResponseType<CoDSetting>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Config() =>
        await _paymentProviderService.GetSettings<CoDSetting>(PaymentProviderHelper.CODProviderId) is { } settings ? Ok(settings) : NotFound();

    /// <summary>Saves the cash on delivery settings.</summary>
    [HttpPut("config")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> Config([FromBody] CoDSetting model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return await _paymentProviderService.SaveSettings(PaymentProviderHelper.CODProviderId, model) ? Accepted() : NotFound();
    }
}
