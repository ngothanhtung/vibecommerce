using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Module.Payments.BackOffice.Services;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.BackOffice.Security;

namespace VibeCommerce.Module.Payments.BackOfficeApi.Controllers;

[Area("Payments")]
[RequirePermission(Permissions.OrdersView)]
[Route("api/payments")]
public class PaymentApiController(IPaymentAdminService paymentService) : Controller
{
    private readonly IPaymentAdminService _paymentService = paymentService;

    /// <summary>Payments of an order.</summary>
    [HttpGet("/api/orders/{orderId}/payments")]
    [ProducesResponseType<System.Collections.Generic.IList<BackOffice.ViewModels.OrderPaymentItem>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> GetByOrder(long orderId) => Ok(await _paymentService.GetOrderPayments(orderId));
}
