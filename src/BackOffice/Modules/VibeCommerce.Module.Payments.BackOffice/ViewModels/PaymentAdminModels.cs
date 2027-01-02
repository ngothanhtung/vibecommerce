using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;

namespace VibeCommerce.Module.Payments.BackOffice.ViewModels;

public record PaymentProviderListItem(string Id, string Name, bool IsEnabled, string ConfigureUrl);

public record OrderPaymentItem(
    long Id,
    decimal Amount,
    string AmountString,
    decimal PaymentFee,
    string PaymentFeeString,
    long OrderId,
    string GatewayTransactionId,
    string Status,
    DateTimeOffset CreatedOn);

/// <summary>What can still be given back for an order, and every refund so far (newest first).</summary>
/// <param name="Problem">Why nothing can be refunded here at all (an order of a seller is refunded on its main order), or null.</param>
public record OrderRefunds(
    decimal PaidAmount,
    decimal RefundedAmount,
    decimal PendingAmount,
    decimal RefundableAmount,
    string Problem,
    IList<RefundSource> Sources,
    IList<RefundItem> Refunds);

/// <summary>A payment (or the cash collected on delivery: <c>PaymentId</c> null) that money can be given back from.</summary>
/// <param name="Automatic">The gateway gives the money back itself; otherwise the refund is made outside and recorded.</param>
public record RefundSource(
    long? PaymentId,
    string PaymentMethod,
    string GatewayTransactionId,
    decimal PaidAmount,
    decimal RefundedAmount,
    decimal PendingAmount,
    decimal RefundableAmount,
    bool Automatic,
    DateTimeOffset? PaidOn);

/// <param name="Status">RefundStatus: 10 pending, 20 succeeded, 30 failed.</param>
/// <param name="Warning">The refund went through but something after it did not (only in the answer of a write).</param>
public record RefundItem(
    long Id,
    long? PaymentId,
    string PaymentMethod,
    decimal Amount,
    string Reason,
    string Note,
    int Status,
    bool IsManual,
    string GatewayAmount,
    string GatewayCurrency,
    string GatewayRefundId,
    string Message,
    DateTimeOffset CreatedOn,
    string CreatedByName,
    DateTimeOffset? CompletedOn,
    string Warning = null);

public class RefundForm
{
    /// <summary>The payment to give back; null = cash collected on delivery.</summary>
    public long? PaymentId { get; set; }

    public decimal Amount { get; set; }

    /// <summary>customer-request, returned, out-of-stock, damaged, duplicate or other (which needs a note).</summary>
    [Required]
    public string Reason { get; set; }

    [StringLength(1000)]
    public string Note { get; set; }

    /// <summary>The money was given back outside the app: only record it.</summary>
    public bool IsManual { get; set; }

    /// <summary>Move the order to "Refunded" once the money is back (only when nothing is left to refund).</summary>
    public bool SetOrderRefunded { get; set; }

    /// <summary>A new id per opened form (letters, digits, dashes): the same id again answers with the refund already made.</summary>
    [Required]
    [StringLength(50, MinimumLength = 8)]
    public string RequestKey { get; set; }
}

/// <summary>Settles a pending refund by hand after looking it up at the gateway.</summary>
public class RefundResolveForm
{
    /// <summary>The gateway did give the money back (false = it did not).</summary>
    public bool Succeeded { get; set; }

    [StringLength(1000)]
    public string Note { get; set; }
}
