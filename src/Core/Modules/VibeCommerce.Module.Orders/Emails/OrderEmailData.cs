using System;
using System.Collections.Generic;
using VibeCommerce.Module.Core.Emails;

namespace VibeCommerce.Module.Orders.Emails;

/// <summary>An order as it was placed: changes made later do not change the email.</summary>
public sealed record OrderPlacedData
{
    public long OrderId { get; init; }

    public string CustomerName { get; init; }

    public DateTimeOffset CreatedOn { get; init; }

    /// <summary>The shopper has still to pay online or by transfer.</summary>
    public bool AwaitingPayment { get; init; }

    public string ContactName { get; init; }

    public string Phone { get; init; }

    public string AddressLine { get; init; }

    public string Area { get; init; }

    public IReadOnlyList<OrderPlacedLine> Lines { get; init; } = [];

    public decimal Discount { get; init; }

    public decimal PaymentFee { get; init; }

    public decimal ShippingFee { get; init; }

    public decimal ServiceCharge { get; init; }

    public decimal Tax { get; init; }

    public decimal RewardPoints { get; init; }

    public decimal GiftCards { get; init; }

    public decimal Total { get; init; }

    public EmailCurrency Currency { get; init; }
}

public sealed record OrderPlacedLine(string Name, decimal Price, int Quantity);

/// <summary>Something happened to an order: money came in, went back, or the order was canceled.</summary>
public sealed record OrderNoticeData(long OrderId, string CustomerName, decimal Amount, EmailCurrency Currency);

public sealed record ShipmentDispatchedData(long OrderId, string CustomerName, string Carrier, string TrackingNumber, string TrackingUrl, DateTimeOffset? ExpectedOn);

/// <summary>Only the card's id: its code is read when the email is sent.</summary>
public sealed record GiftCardEmailData(long GiftCardId, EmailCurrency Currency);

public enum ReturnRequestEmailKind
{
    /// <summary>To the customer: the store got the request.</summary>
    Received = 1,

    /// <summary>To the store's own address: a customer asks to return something.</summary>
    ForStore = 2,

    StatusChanged = 3
}

public sealed record ReturnRequestEmailData
{
    public ReturnRequestEmailKind Kind { get; init; }

    public long OrderId { get; init; }

    /// <summary>Name of the customer, else the masked address.</summary>
    public string Customer { get; init; }

    public string Reason { get; init; }

    public string Action { get; init; }

    public string Comments { get; init; }

    public IReadOnlyList<ReturnRequestEmailLine> Lines { get; init; } = [];
}

/// <param name="Status">UI-string key.</param>
public sealed record ReturnRequestEmailLine(string Number, string Product, int Quantity, string Status);

/// <summary>Everything the affiliate emails may say; each uses its own part.</summary>
public sealed record AffiliateEmailData
{
    public string Name { get; init; }

    /// <summary>Reason of a refusal, note of a payout or description of a tier.</summary>
    public string Note { get; init; }

    public long PayoutId { get; init; }

    public decimal Amount { get; init; }

    public string BankAccount { get; init; }

    public string TransactionReference { get; init; }

    public string TierName { get; init; }

    public decimal TierRate { get; init; }

    public EmailCurrency Currency { get; init; }
}
