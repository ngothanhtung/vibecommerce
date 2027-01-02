using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Module.Orders.BackOffice.Services;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.BackOffice.Security;

namespace VibeCommerce.Module.Orders.BackOfficeApi.Controllers;

[Area("Orders")]
[RequirePermission(Permissions.OrdersView)]
public class OrderHistoryApiController(IOrderAdminService orderService) : Controller
{
    private readonly IOrderAdminService _orderService = orderService;

    /// <summary>Changes of an order, newest first.</summary>
    [HttpGet("api/orders/{orderId}/history")]
    [ProducesResponseType<System.Collections.Generic.IList<BackOffice.ViewModels.OrderHistoryItem>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(long orderId) => Ok(await _orderService.GetHistory(orderId));
}
