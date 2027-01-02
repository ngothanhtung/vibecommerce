using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using System.Threading.Tasks;
using VibeCommerce.Module.PaymentNganLuong.Models;
using VibeCommerce.Module.PaymentNganLuong.ViewModels;
using VibeCommerce.Module.Payments.BackOffice.Services;
using VibeCommerce.Module.Payments.Models;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.BackOffice.Security;

namespace VibeCommerce.Module.PaymentNganLuong.BackOfficeApi.Controllers;

[Area("PaymentNganLuong")]
[RequirePermission(Permissions.StoreSettingsManage)]
[Route("api/ngan-luong")]
public class NganLuongApiController(IPaymentProviderAdminService paymentProviderService) : Controller
{
    private readonly IPaymentProviderAdminService _paymentProviderService = paymentProviderService;

    /// <summary>Gets the Ngân Lượng settings.</summary>
    [HttpGet("config")]
    [ProducesResponseType<NganLuongConfigForm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Config() =>
        await _paymentProviderService.GetSettings<NganLuongConfigForm>(PaymentProviderHelper.NganLuongPaymentProviderId) is { } settings ? Ok(settings) : NotFound();

    /// <summary>Saves the Ngân Lượng settings.</summary>
    [HttpPut("config")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> Config([FromBody] NganLuongConfigForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return await _paymentProviderService.SaveSettings(PaymentProviderHelper.NganLuongPaymentProviderId, model) ? Accepted() : NotFound();
    }
}
