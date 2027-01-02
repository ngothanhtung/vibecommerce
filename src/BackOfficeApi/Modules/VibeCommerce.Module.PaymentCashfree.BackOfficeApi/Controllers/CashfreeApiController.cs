using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using System.Threading.Tasks;
using VibeCommerce.Module.PaymentCashfree.Models;
using VibeCommerce.Module.PaymentCashfree.ViewModels;
using VibeCommerce.Module.Payments.BackOffice.Services;
using VibeCommerce.Module.Payments.Models;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.BackOffice.Security;

namespace VibeCommerce.Module.PaymentCashfree.BackOfficeApi.Controllers;

[Area("PaymentCashfree")]
[RequirePermission(Permissions.StoreSettingsManage)]
[Route("api/cashfree")]
public class CashfreeApiController(IPaymentProviderAdminService paymentProviderService) : Controller
{
    private readonly IPaymentProviderAdminService _paymentProviderService = paymentProviderService;

    /// <summary>Gets the Cashfree settings.</summary>
    [HttpGet("config")]
    [ProducesResponseType<CashfreeConfigForm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Config() =>
        await _paymentProviderService.GetSettings<CashfreeConfigForm>(PaymentProviderHelper.CashfreeProviderId) is { } settings ? Ok(settings) : NotFound();

    /// <summary>Saves the Cashfree settings.</summary>
    [HttpPut("config")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> Config([FromBody] CashfreeConfigForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return await _paymentProviderService.SaveSettings(PaymentProviderHelper.CashfreeProviderId, model) ? Accepted() : NotFound();
    }
}
