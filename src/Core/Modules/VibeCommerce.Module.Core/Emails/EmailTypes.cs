using System.Collections.Generic;

namespace VibeCommerce.Module.Core.Emails;

/// <summary>Names of the emails, as stored on <see cref="Models.EmailJob.Type"/>.</summary>
public static class EmailTypes
{
    public const string OrderPlaced = "ORDER_PLACED";
    public const string PaymentSucceeded = "PAYMENT_SUCCEEDED";
    public const string OrderCanceled = "ORDER_CANCELED";
    public const string ShipmentDispatched = "SHIPMENT_DISPATCHED";
    public const string RefundSucceeded = "REFUND_SUCCEEDED";
    public const string AccountInvitation = "ACCOUNT_INVITATION";
    public const string PasswordReset = "PASSWORD_RESET";
    public const string GiftCard = "GIFT_CARD";
    public const string ReturnRequest = "RETURN_REQUEST";
    public const string AffiliateApproved = "AFFILIATE_APPROVED";
    public const string AffiliateRejected = "AFFILIATE_REJECTED";
    public const string AffiliatePayoutPaid = "AFFILIATE_PAYOUT_PAID";
    public const string AffiliatePayoutRejected = "AFFILIATE_PAYOUT_REJECTED";
    public const string AffiliateTierUpgraded = "AFFILIATE_TIER_UPGRADED";
    public const string BackInStock = "BACK_IN_STOCK";
    public const string StockAlert = "STOCK_ALERT";
    public const string WishListShare = "WISHLIST_SHARE";

    /// <summary>Emails to customers the store can turn off, and whether they are on until it decides.</summary>
    public static readonly IReadOnlyDictionary<string, bool> Optional = new Dictionary<string, bool>
    {
        [OrderPlaced] = true,
        [PaymentSucceeded] = false,
        [OrderCanceled] = false,
        [ShipmentDispatched] = false,
        [RefundSucceeded] = false
    };

    /// <summary>
    /// Emails that were sent directly before the queue existed: each moves to the queue when setting Emails.QueuedTypes names
    /// it, and back when it is taken out. The others only ever go through the queue.
    /// </summary>
    public static readonly IReadOnlyList<string> Movable =
    [
        AccountInvitation, PasswordReset, GiftCard, ReturnRequest,
        AffiliateApproved, AffiliateRejected, AffiliatePayoutPaid, AffiliatePayoutRejected, AffiliateTierUpgraded,
        BackInStock, StockAlert
    ];

    /// <summary>Their link is made for one request of one person: staff send a new one from the account, not from the email log.</summary>
    public static bool IsAccountLink(string type) => type is AccountInvitation or PasswordReset;
}
