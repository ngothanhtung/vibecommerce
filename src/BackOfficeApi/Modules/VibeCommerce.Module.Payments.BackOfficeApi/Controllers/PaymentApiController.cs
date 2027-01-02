using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Module.Payments.BackOffice.Services;
using VibeCommerce.Module.Payments.BackOffice.ViewModels;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.BackOffice.Security;

namespace VibeCommerce.Module.Payments.BackOfficeApi.Controllers;

[Area("Payments")]
[RequirePermission(Permissions.OrdersView)]
[Route("api/payments")]
public class PaymentApiController(IPaymentAdminService paymentService, IRefundAdminService refundService) : Controller
{
    private readonly IPaymentAdminService _paymentService = paymentService;
    private readonly IRefundAdminService _refundService = refundService;

    /// <summary>Payments of an order.</summary>
    [HttpGet("/api/orders/{orderId}/payments")]
    [ProducesResponseType<System.Collections.Generic.IList<BackOffice.ViewModels.OrderPaymentItem>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> GetByOrder(long orderId) => Ok(await _paymentService.GetOrderPayments(orderId));

    /// <summary>Refunds of an order and what can still be refunded.</summary>
    [HttpGet("/api/orders/{orderId}/refunds")]
    [ProducesResponseType<OrderRefunds>(StatusCodes.Status200OK)]
    public async Task<IActionResult> GetRefunds(long orderId) => this.ToActionResult(await _refundService.Get(orderId), Ok);

    /// <summary>Refunds all or part of a payment.</summary>
    /// <remarks>
    /// Stripe, PayPal and MoMo payments are refunded through the gateway; others (or `isManual`) are only recorded as paid back
    /// outside. Look at `status` in the answer: 20 = the money is back, 10 = pending (the gateway has not confirmed it; check it,
    /// do not send a new refund), 30 = refused, no money moved. Sending the same `requestKey` again answers with the same refund.
    /// </remarks>
    [RequirePermission(Permissions.OrdersRefund)]
    [HttpPost("/api/orders/{orderId}/refunds")]
    [ProducesResponseType<RefundItem>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Refund(long orderId, [FromBody] RefundForm model) =>
        ModelState.IsValid ? this.ToActionResult(await _refundService.Create(orderId, model), Ok) : BadRequest(ModelState);

    /// <summary>Asks the gateway what became of a pending refund.</summary>
    [RequirePermission(Permissions.OrdersRefund)]
    [HttpPost("/api/orders/{orderId}/refunds/{refundId}/check")]
    [ProducesResponseType<RefundItem>(StatusCodes.Status200OK)]
    public async Task<IActionResult> CheckRefund(long orderId, long refundId) => this.ToActionResult(await _refundService.Check(orderId, refundId), Ok);

    /// <summary>Settles a pending refund by hand.</summary>
    [RequirePermission(Permissions.OrdersRefund)]
    [HttpPut("/api/orders/{orderId}/refunds/{refundId}")]
    [ProducesResponseType<RefundItem>(StatusCodes.Status200OK)]
    public async Task<IActionResult> ResolveRefund(long orderId, long refundId, [FromBody] RefundResolveForm model) =>
        ModelState.IsValid ? this.ToActionResult(await _refundService.Resolve(orderId, refundId, model), Ok) : BadRequest(ModelState);
}
