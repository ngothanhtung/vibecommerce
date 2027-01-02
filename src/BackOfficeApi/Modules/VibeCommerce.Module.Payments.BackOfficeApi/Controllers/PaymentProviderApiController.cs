using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Module.Payments.BackOffice.Services;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.BackOffice.Security;

namespace VibeCommerce.Module.Payments.BackOfficeApi.Controllers;

[Area("Payments")]
[RequirePermission(Permissions.StoreSettingsManage)]
[Route("api/payments-providers")]
public class PaymentProviderApiController(IPaymentProviderAdminService paymentProviderService) : Controller
{
    private readonly IPaymentProviderAdminService _paymentProviderService = paymentProviderService;

    /// <summary>Lists payment methods with their state.</summary>
    [HttpGet]
    [ProducesResponseType<System.Collections.Generic.IList<BackOffice.ViewModels.PaymentProviderListItem>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get() => Json(await _paymentProviderService.GetProviders());

    /// <summary>Offers a payment method at checkout.</summary>
    [HttpPost("{id}/enable")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Enable(string id) => await _paymentProviderService.SetEnabled(id, true) ? NoContent() : NotFound();

    /// <summary>Stops offering a payment method.</summary>
    [HttpPost("{id}/disable")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Disable(string id) => await _paymentProviderService.SetEnabled(id, false) ? NoContent() : NotFound();
}
