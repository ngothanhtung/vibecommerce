using System;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Module.Checkouts.ViewModels;
using VibeCommerce.Module.Orders.BackOffice.Services;
using VibeCommerce.Module.Orders.BackOffice.ViewModels;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.BackOffice.Security;

namespace VibeCommerce.Module.Orders.BackOfficeApi.Controllers;

/// <summary>"Create order" in the back office (see <see cref="IAdminCheckoutService"/>).</summary>
[Area("ShoppingCart")]
[RequirePermission(Permissions.OrdersManage)]
public class CheckoutApiController(IAdminCheckoutService checkoutService) : Controller
{
    private readonly IAdminCheckoutService _checkoutService = checkoutService;

    /// <summary>Starts an order on behalf of a customer (admin "create order"). Prices come from the catalog.</summary>
    [HttpPost("api/checkout/for-customer")]
    [ProducesResponseType<CheckoutVm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> CreateForCustomer([FromBody] AdminCheckoutRequest model) =>
        this.ToActionResult(await _checkoutService.CreateForCustomer(model), checkout => Ok(checkout));

    /// <summary>Gets a checkout started for a customer.</summary>
    [HttpGet("api/checkout/{checkoutId}")]
    [ProducesResponseType<CheckoutVm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> GetCheckout(Guid checkoutId) =>
        this.ToActionResult(await _checkoutService.Get(checkoutId), checkout => Ok(checkout));

    /// <summary>Recalculates tax and shipping for an address and shipping method.</summary>
    [HttpPost("api/checkout/{checkoutId}/update-tax-and-shipping-prices")]
    [ProducesResponseType<CheckoutTaxAndShippingPriceVm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> UpdateTaxAndShippingPrices(Guid checkoutId, [FromBody] TaxAndShippingPriceRequestVm model) =>
        this.ToActionResult(await _checkoutService.UpdateTaxAndShippingPrices(checkoutId, model), prices => Ok(prices));

    /// <summary>Places the order of a checkout.</summary>
    /// <param name="draftId">The draft order it was made from, which is closed.</param>
    [HttpPost("api/checkout/{checkoutId}/order")]
    [ProducesResponseType<CreatedId>(StatusCodes.Status201Created)]
    public async Task<IActionResult> CreateOrder(Guid checkoutId, [FromBody] DeliveryInformationVm deliveryInformationVm, [FromQuery] long? draftId) =>
        this.ToActionResult(await _checkoutService.PlaceOrder(checkoutId, deliveryInformationVm, draftId), id => Created($"/api/orders/{id}", new { id }));

    /// <summary>Saved addresses of a customer.</summary>
    [HttpGet("api/users/{userId}/addresses")]
    [ProducesResponseType<CustomerAddresses>(StatusCodes.Status200OK)]
    public async Task<IActionResult> UserAddress(long userId) =>
        await _checkoutService.GetCustomerAddresses(userId) is { } addresses ? Ok(addresses) : NotFound();
}
