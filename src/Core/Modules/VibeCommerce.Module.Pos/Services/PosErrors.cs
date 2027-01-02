using System.Collections.Generic;

namespace VibeCommerce.Module.Pos.Services;

/// <summary>
/// Error codes of the cash register services (<c>Result.Error</c>). The POS API answers them as 422 ProblemDetails with
/// <c>code</c> (the desktop app translates by code); the back office shows <see cref="Describe"/>.
/// </summary>
public static class PosErrors
{
    public const string RegisterNameRequired = "pos-register-name-required";
    public const string RegisterCodeInvalid = "pos-register-code-invalid";
    public const string RegisterCodeTaken = "pos-register-code-taken";
    public const string WarehouseInvalid = "pos-warehouse-invalid";
    public const string RegisterShiftOpen = "pos-register-shift-open";
    public const string RegisterInUse = "pos-register-in-use";
    public const string RegisterInactive = "pos-register-inactive";
    public const string PairingCodeInvalid = "pos-pairing-code-invalid";
    public const string DeviceNameRequired = "pos-device-name-required";
    public const string DeviceNotPaired = "device-not-paired";
    public const string PermissionRequired = "pos-permission-required";
    public const string ShiftNotOpen = "pos-shift-not-open";
    public const string ShiftOpenByOther = "pos-shift-open-by-other";
    public const string ShiftClosed = "pos-shift-closed";
    public const string ShiftHasPendingPayments = "pos-shift-has-pending-payments";
    public const string ShiftNoteRequired = "pos-shift-note-required";
    public const string AmountInvalid = "pos-amount-invalid";
    public const string ReasonRequired = "pos-reason-required";
    public const string ProductNotFound = "pos-product-not-found";
    public const string CustomerNameRequired = "pos-customer-name-required";
    public const string CustomerPhoneInvalid = "pos-customer-phone-invalid";
    public const string CustomerEmailInvalid = "pos-customer-email-invalid";
    public const string CustomerEmailTaken = "pos-customer-email-taken";
    public const string CustomerNotFound = "pos-customer-not-found";
    public const string CartEmpty = "pos-cart-empty";
    public const string QuantityInvalid = "pos-quantity-invalid";
    public const string ProductNotSellable = "pos-product-not-sellable";
    public const string SaleIdRequired = "pos-sale-id-required";
    public const string SaleIdConflict = "pos-sale-id-conflict";
    public const string PaymentMethodInvalid = "pos-payment-method-invalid";
    public const string CashInsufficient = "pos-cash-insufficient";
    public const string OutOfStock = "pos-out-of-stock";
    public const string CouponInvalid = "pos-coupon-invalid";
    public const string SaleFailed = "pos-sale-failed";
    public const string OrderNotFound = "pos-order-not-found";
    public const string OrderAlreadyPaid = "pos-order-already-paid";
    public const string OrderNotPendingTransfer = "pos-order-not-pending-transfer";
    public const string TransferReferenceInvalid = "pos-transfer-reference-invalid";
    public const string OrderNotPaid = "pos-order-not-paid";
    public const string RegisterHasOpenTabs = "pos-register-has-open-tabs";
    public const string NotRestaurant = "pos-not-restaurant";
    public const string TableNotFound = "pos-table-not-found";
    public const string TableOccupied = "pos-table-occupied";
    public const string TableNameRequired = "pos-table-name-required";
    public const string TableNameTaken = "pos-table-name-taken";
    public const string TableHasOpenTab = "pos-table-has-open-tab";
    public const string TabNotFound = "pos-tab-not-found";
    public const string TabNotOpen = "pos-tab-not-open";
    public const string TabTypeInvalid = "pos-tab-type-invalid";
    public const string TabGuestsInvalid = "pos-tab-guests-invalid";
    public const string TabContactRequired = "pos-tab-contact-required";
    public const string TabHasUnpaidItems = "pos-tab-has-unpaid-items";
    public const string TabHasPendingPayment = "pos-tab-has-pending-payment";
    public const string TabNothingToPay = "pos-tab-nothing-to-pay";
    public const string TabSameTab = "pos-tab-same-tab";
    public const string TabLineNotFound = "pos-tab-line-not-found";
    public const string TabCancelReasonRequired = "pos-tab-cancel-reason-required";
    public const string VoidReasonRequired = "pos-void-reason-required";
    public const string ModifierInvalid = "pos-modifier-invalid";
    public const string ModifierRequired = "pos-modifier-required";
    public const string NoteTooLong = "pos-note-too-long";
    public const string TicketNotFound = "pos-ticket-not-found";
    public const string StationNameRequired = "pos-station-name-required";
    public const string ModifierGroupInvalid = "pos-modifier-group-invalid";

    private static readonly Dictionary<string, string> Messages = new()
    {
        [RegisterNameRequired] = "Enter the register name.",
        [RegisterCodeInvalid] = "The register code is 1–20 unaccented letters, digits or hyphens.",
        [RegisterCodeTaken] = "This code is already used by another register.",
        [WarehouseInvalid] = "Choose an active warehouse of the store (not one of a seller).",
        [RegisterShiftOpen] = "The register has an open shift. Close it before deactivating the register or changing its warehouse or type.",
        [RegisterHasOpenTabs] = "The register still has open table orders. Pay or cancel them before deactivating the register or changing its warehouse or type.",
        [RegisterInUse] = "This register has shifts or sales, so it cannot be deleted. Take it out of use instead.",
        [RegisterInactive] = "The register is no longer in use.",
        [PairingCodeInvalid] = "The pairing code is invalid, used or expired.",
        [DeviceNameRequired] = "Enter the device name.",
        [DeviceNotPaired] = "The device is not paired or has been revoked.",
        [PermissionRequired] = "This account may not sell at the counter.",
        [ShiftNotOpen] = "The signed-in cashier has no open shift on this register. Open a shift before selling.",
        [ShiftOpenByOther] = "Another cashier has an open shift on this register. It must be closed first.",
        [ShiftClosed] = "The shift is closed.",
        [ShiftHasPendingPayments] = "The shift still has VietQR orders awaiting payment. Confirm or cancel them before closing the shift.",
        [ShiftNoteRequired] = "The counted cash differs from the expected cash. Add a note explaining the difference.",
        [AmountInvalid] = "Invalid amount.",
        [ReasonRequired] = "Enter the reason for the pay-in or pay-out.",
        [ProductNotFound] = "No sellable product has this code.",
        [CustomerNameRequired] = "Enter the customer's full name.",
        [CustomerPhoneInvalid] = "Invalid phone number.",
        [CustomerEmailInvalid] = "Invalid email.",
        [CustomerEmailTaken] = "This email already has an account. Find the customer by that email.",
        [CustomerNotFound] = "No customer found.",
        [CartEmpty] = "The cart is empty.",
        [QuantityInvalid] = "Invalid quantity.",
        [ProductNotSellable] = "The cart has a product that can no longer be sold at the counter. Remove the line and try again.",
        [SaleIdRequired] = "The register's sale id is missing.",
        [SaleIdConflict] = "This sale id was already used for another cart.",
        [PaymentMethodInvalid] = "The payment method is not available.",
        [CashInsufficient] = "The cash received is less than the total to pay.",
        [OutOfStock] = "The register's warehouse does not have enough stock for this order.",
        [CouponInvalid] = "The coupon cannot be used. Remove it and try again.",
        [SaleFailed] = "The order could not be created.",
        [OrderNotFound] = "The order was not found on this register.",
        [OrderAlreadyPaid] = "The order is paid, so it cannot be canceled at the register.",
        [OrderNotPendingTransfer] = "The order is no longer waiting for a transfer.",
        [TransferReferenceInvalid] = "The transaction reference can have at most 100 characters.",
        [OrderNotPaid] = "The order is not paid yet, so it has no receipt.",
        [NotRestaurant] = "This register is not of the restaurant type.",
        [TableNotFound] = "The table was not found.",
        [TableOccupied] = "The table is occupied.",
        [TableNameRequired] = "Enter the table name.",
        [TableNameTaken] = "The table name is used twice.",
        [TableHasOpenTab] = "The table is occupied, so it cannot be removed yet.",
        [TabNotFound] = "The table order was not found.",
        [TabNotOpen] = "The table order is closed.",
        [TabTypeInvalid] = "Invalid order type.",
        [TabGuestsInvalid] = "Invalid number of guests.",
        [TabContactRequired] = "A delivery order needs the recipient's name, phone number and address.",
        [TabHasUnpaidItems] = "The order still has unpaid items. Void the items sent to the kitchen or take payment first.",
        [TabHasPendingPayment] = "The order still has a bill awaiting a transfer. Confirm or cancel the transfer first.",
        [TabNothingToPay] = "There is nothing left to pay.",
        [TabSameTab] = "Choose another table.",
        [TabLineNotFound] = "The item was not found in the order.",
        [TabCancelReasonRequired] = "Enter a reason for canceling the order.",
        [VoidReasonRequired] = "Enter a reason for voiding the item.",
        [ModifierInvalid] = "Invalid item option.",
        [ModifierRequired] = "This item needs all its required options.",
        [NoteTooLong] = "The note is too long.",
        [TicketNotFound] = "The kitchen ticket was not found.",
        [StationNameRequired] = "Enter the kitchen station name.",
        [ModifierGroupInvalid] = "An option group needs a name, at least one choice, and a minimum that is not above the maximum."
    };

    /// <summary>Message for a code (the code itself when unknown, e.g. an already readable message).</summary>
    public static string Describe(string code) => code != null && Messages.TryGetValue(code, out var message) ? message : code;

    public static bool IsKnown(string code) => code != null && Messages.ContainsKey(code);
}
