using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Module.Shipping.BackOffice.Services;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.BackOffice.Security;

namespace VibeCommerce.Module.Shipping.BackOfficeApi.Controllers;

[Area("Shipping")]
[RequirePermission(Permissions.StoreSettingsManage)]
[Route("api/shipping-providers")]
public class ShippingProviderApiController(IShippingProviderAdminService shippingProviderService) : Controller
{
    private readonly IShippingProviderAdminService _shippingProviderService = shippingProviderService;

    /// <summary>Lists shipping methods with their state.</summary>
    [HttpGet]
    [ProducesResponseType<System.Collections.Generic.IList<BackOffice.ViewModels.ShippingProviderListItem>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get() => Json(await _shippingProviderService.GetProviders());

    /// <summary>Offers a shipping method at checkout.</summary>
    [HttpPost("{id}/enable")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Enable(string id) => await _shippingProviderService.SetEnabled(id, true) ? NoContent() : NotFound();

    /// <summary>Stops offering a shipping method.</summary>
    [HttpPost("{id}/disable")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Disable(string id) => await _shippingProviderService.SetEnabled(id, false) ? NoContent() : NotFound();
}
