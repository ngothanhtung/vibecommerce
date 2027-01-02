using System;
using System.ComponentModel.DataAnnotations;
using VibeCommerce.Infrastructure.Models;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Orders.Models;

namespace VibeCommerce.Module.Payments.Models;

/// <summary>
/// Money given back for an order, fully or partly. The row is written (Pending) before the gateway is asked, so a refund
/// whose answer was lost still counts against what can be refunded and is never sent twice.
/// </summary>
public class PaymentRefund : EntityBase
{
    public long OrderId { get; set; }

    public Order Order { get; set; }

    /// <summary>The payment given back; null = an order without a recorded payment (cash on delivery).</summary>
    public long? PaymentId { get; set; }

    public Payment Payment { get; set; }

    /// <summary>In the store's currency, like the payment.</summary>
    public decimal Amount { get; set; }

    /// <summary>One of <see cref="RefundReasons"/>.</summary>
    [StringLength(50)]
    public string Reason { get; set; }

    [StringLength(1000)]
    public string Note { get; set; }

    public RefundStatus Status { get; set; }

    /// <summary>Paid back outside the app (cash, bank transfer, the gateway's own dashboard) and only recorded here.</summary>
    public bool IsManual { get; set; }

    [StringLength(450)]
    public string PaymentMethod { get; set; }

    /// <summary>Sent by the admin page (one per opened form): sending the same form again gives the same refund back.</summary>
    [Required]
    [StringLength(64)]
    public string RequestKey { get; set; }

    /// <summary>What the gateway is asked to give back in the currency it charged, e.g. "12.50" and "USD".</summary>
    [StringLength(50)]
    public string GatewayAmount { get; set; }

    [StringLength(3)]
    public string GatewayCurrency { get; set; }

    [StringLength(450)]
    public string GatewayRefundId { get; set; }

    /// <summary>The gateway's reason for a refusal, or what is known about a refund still waiting.</summary>
    public string Message { get; set; }

    /// <summary>The order becomes "Refunded" once this refund succeeds (asked for when it gives back everything left).</summary>
    public bool SetsOrderRefunded { get; set; }

    public DateTimeOffset CreatedOn { get; set; } = DateTimeOffset.UtcNow;

    public long CreatedById { get; set; }

    public User CreatedBy { get; set; }

    public DateTimeOffset? CompletedOn { get; set; }

    /// <summary>The idempotency key sent to the gateway (letters, digits and dashes; also the refund's order id at MoMo).</summary>
    public string GatewayKey => $"refund-{OrderId}-{RequestKey}";
}

public enum RefundStatus
{
    /// <summary>Sent, and the gateway has not finished it or its answer was lost.</summary>
    Pending = 10,

    Succeeded = 20,

    /// <summary>Refused: no money moved.</summary>
    Failed = 30
}

public static class RefundReasons
{
    public const string CustomerRequest = "customer-request";
    public const string Returned = "returned";
    public const string OutOfStock = "out-of-stock";
    public const string Damaged = "damaged";
    public const string Duplicate = "duplicate";
    public const string Other = "other";

    public static readonly string[] All = [CustomerRequest, Returned, OutOfStock, Damaged, Duplicate, Other];
}
