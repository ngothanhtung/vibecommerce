using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using VibeCommerce.Module.Core.Services;

namespace VibeCommerce.Module.Checkouts.ViewModels;

public class CheckoutVm(ICurrencyService currencyService)
{
    private readonly ICurrencyService _currencyService = currencyService;

    public Guid Id { get; set; }

    public bool LockedOnCheckout { get; set; }

    public string CouponCode { get; set; }

    public decimal SubTotal { get; set; }

    public string SubTotalString { get { return _currencyService.FormatPrice(SubTotal); } }

    public decimal Discount { get; set; }

    public string DiscountString { get { return _currencyService.FormatPrice(Discount); } }

    public string CouponValidationErrorMessage { get; set; }

    public bool IsProductPriceIncludeTax { get; set; }

    public decimal? TaxAmount { get; set; }

    public string OrderNote { get; set; }

    public string TaxAmountString
    {
        get
        {
            return TaxAmount.HasValue ? _currencyService.FormatPrice(TaxAmount.Value) : "-";
        }
    }

    /// <summary>Shipping fee to pay: the chosen method's price minus <see cref="ShippingDiscount"/>.</summary>
    public decimal? ShippingAmount { get; set; }

    /// <summary>Discount on the shipping fee (shipping discounts), already taken off <see cref="ShippingAmount"/>.</summary>
    public decimal ShippingDiscount { get; set; }

    public string ShippingDiscountString { get { return _currencyService.FormatPrice(ShippingDiscount); } }

    /// <summary>Names of the discounts applied (automatic and coupon), comma-separated.</summary>
    public string DiscountNames { get; set; }

    public string ShippingAmountString
    {
        get { return ShippingAmount.HasValue ? _currencyService.FormatPrice(ShippingAmount.Value) : "-"; }
    }

    public decimal SubTotalWithDiscount
    {
        get
        {
            return SubTotal - Discount;
        }
    }

    public decimal SubTotalWithDiscountWithoutTax
    {
        get
        {
            if (IsProductPriceIncludeTax)
            {
                return SubTotalWithDiscount - TaxAmount ?? 0;
            }

            return SubTotalWithDiscount;
        }
    }

    /// <summary>Total to pay before reward points (goods after discounts, tax, shipping).</summary>
    public decimal OrderTotalBeforeRewardPoints
    {
        get
        {
            if (IsProductPriceIncludeTax)
            {
                return SubTotal + (ShippingAmount ?? 0) - Discount;
            }

            return SubTotal + (TaxAmount ?? 0) + (ShippingAmount ?? 0) - Discount;
        }
    }

    /// <summary>Total to pay: <see cref="OrderTotalBeforeRewardPoints"/> minus the reward points used, then the gift cards.</summary>
    public decimal OrderTotal => OrderTotalBeforeRewardPoints - RedeemedRewardPointsAmount - GiftCardAmount;

    /// <summary>False when reward points and gift cards cover the whole order (placed without a payment method).</summary>
    public bool PaymentRequired => OrderTotal > 0;

    /// <summary>Shoppers can enter gift card codes (setting GiftCards.ShowGiftCardBox).</summary>
    public bool GiftCardBoxEnabled { get; set; }

    /// <summary>Usable gift cards entered, with what each pays on this order.</summary>
    public IList<CheckoutGiftCardVm> AppliedGiftCards { get; set; } = [];

    public decimal GiftCardAmount { get; set; }

    public string GiftCardAmountString { get { return _currencyService.FormatPrice(GiftCardAmount); } }

    /// <summary>The program is on and the shopper has an account (guests neither earn nor spend points).</summary>
    public bool RewardPointsEnabled { get; set; }

    /// <summary>Points the shopper can use now.</summary>
    public int RewardPointsBalance { get; set; }

    /// <summary>Balance needed before points can be used (setting); the shopper's balance may be lower.</summary>
    public int RewardPointsMinimumToUse { get; set; }

    /// <summary>Points this order can use (limits applied) and their value, whether or not they are used.</summary>
    public int RewardPointsUsable { get; set; }

    public decimal RewardPointsUsableAmount { get; set; }

    public string RewardPointsUsableAmountString { get { return _currencyService.FormatPrice(RewardPointsUsableAmount); } }

    /// <summary>The shopper chose to use points.</summary>
    public bool UseRewardPoints { get; set; }

    /// <summary>Points used on the order (0 unless <see cref="UseRewardPoints"/>).</summary>
    public int RedeemedRewardPoints { get; set; }

    public decimal RedeemedRewardPointsAmount { get; set; }

    public string RedeemedRewardPointsAmountString { get { return _currencyService.FormatPrice(RedeemedRewardPointsAmount); } }

    /// <summary>Points the order will earn, when the store shows it (null otherwise).</summary>
    public int? RewardPointsToEarn { get; set; }

    public string OrderTotalString { get { return _currencyService.FormatPrice(OrderTotal); } }

    /// <summary>What the shopper really pays, in the store's currency; null when they already see that currency.</summary>
    public string ChargedTotalString { get { return _currencyService.Display is { IsStore: false } ? _currencyService.FormatCurrency(OrderTotal) : null; } }

    /// <summary>Code of the currency the shopper sees, for the note beside <see cref="ChargedTotalString"/>.</summary>
    public string DisplayCurrencyCode { get { return _currencyService.Display?.Code; } }

    public IList<CheckoutItemVm> Items { get; set; } = [];

    public bool IsValid
    {
        get
        {
            foreach (var item in Items)
            {
                if (!item.IsProductAvailabeToOrder)
                {
                    return false;
                }

                if (item.ProductStockTrackingIsEnabled && item.ProductStockQuantity < item.Quantity)
                {
                    return false;
                }
            }

            return true;
        }
    }
}
