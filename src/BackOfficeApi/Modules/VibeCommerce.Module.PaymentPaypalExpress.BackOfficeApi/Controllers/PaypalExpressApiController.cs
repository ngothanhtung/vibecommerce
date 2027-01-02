using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using System.Threading.Tasks;
using VibeCommerce.Module.PaymentPaypalExpress.Models;
using VibeCommerce.Module.PaymentPaypalExpress.ViewModels;
using VibeCommerce.Module.Payments.BackOffice.Services;
using VibeCommerce.Module.Payments.Models;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.BackOffice.Security;

namespace VibeCommerce.Module.PaymentPaypalExpress.BackOfficeApi.Controllers;

[Area("PaymentPaypalExpress")]
[RequirePermission(Permissions.StoreSettingsManage)]
[Route("api/paypal-express")]
public class PaypalExpressApiController(IPaymentProviderAdminService paymentProviderService) : Controller
{
    private readonly IPaymentProviderAdminService _paymentProviderService = paymentProviderService;

    /// <summary>Gets the PayPal settings.</summary>
    [HttpGet("config")]
    [ProducesResponseType<PaypalExpressConfigForm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Config() =>
        await _paymentProviderService.GetSettings<PaypalExpressConfigForm>(PaymentProviderHelper.PaypalExpressProviderId) is { } settings ? Ok(settings) : NotFound();

    /// <summary>Saves the PayPal settings.</summary>
    [HttpPut("config")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> Config([FromBody] PaypalExpressConfigForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return await _paymentProviderService.SaveSettings(PaymentProviderHelper.PaypalExpressProviderId, model) ? Accepted() : NotFound();
    }
}
