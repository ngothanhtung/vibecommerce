using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;

namespace VibeCommerce.Module.Core.Data;

/// <summary>
/// A currency the store can be set to (setup wizard, settings page). The admin and the POS app map the same cultures to
/// currency codes in their lib/format.ts.
/// </summary>
/// <param name="VndRate">Rounded price of one unit in VND: puts the sample prices and the default amounts in this
/// currency. Never used for a real payment.</param>
/// <param name="PriceStep">Sample prices are rounded to a multiple of this.</param>
public sealed record StoreCurrency(string Code, string Culture, int DecimalPlaces, decimal VndRate, decimal PriceStep)
{
    public const string CultureKey = "Global.CurrencyCulture";

    public const string DecimalPlacesKey = "Global.CurrencyDecimalPlace";

    /// <summary>Settings holding an amount of money, with their default in VND.</summary>
    public static readonly IReadOnlyDictionary<string, decimal> AmountSettings = new Dictionary<string, decimal>
    {
        ["RewardPoints.ExchangeRate"] = 1_000,
        ["RewardPoints.PointsForPurchasesAmount"] = 100_000,
        ["Affiliates.MinimumPayout"] = 200_000
    };

    public static readonly StoreCurrency Vnd = new("VND", "vi-VN", 0, 1, 1000);

    public static readonly IReadOnlyList<StoreCurrency> All =
    [
        Vnd,
        new("USD", "en-US", 2, 25_000, 0.1m),
        new("JPY", "ja-JP", 0, 165, 10),
        new("KRW", "ko-KR", 0, 18, 100),
        new("EUR", "de-DE", 2, 28_000, 0.1m),
        new("GBP", "en-GB", 2, 33_000, 0.1m),
        new("AUD", "en-AU", 2, 16_500, 0.1m),
        new("SGD", "en-SG", 2, 19_500, 0.1m),
        new("THB", "th-TH", 0, 750, 1),
        new("CNY", "zh-CN", 2, 3_500, 0.5m)
    ];

    public static StoreCurrency FindByCode(string code) => All.FirstOrDefault(x => string.Equals(x.Code, code, StringComparison.OrdinalIgnoreCase));

    public static StoreCurrency FindByCulture(string culture) => All.FirstOrDefault(x => string.Equals(x.Culture, culture, StringComparison.OrdinalIgnoreCase));

    /// <summary>
    /// The value of an <see cref="AmountSettings"/> row in this currency. A default stays the default, however many times
    /// the currency changes; an amount typed by an admin is converted.
    /// </summary>
    public decimal ConvertSetting(string key, decimal amount, StoreCurrency from)
    {
        var standard = AmountSettings[key];
        return amount == from.RoundAmount(standard, Vnd) ? RoundAmount(standard, Vnd) : RoundAmount(amount, from);
    }

    /// <summary>The <see cref="AmountSettings"/> found in <paramref name="rows"/> (saved settings, with the currency), in this currency; empty when it is already the store's.</summary>
    public Dictionary<string, string> ConvertSettings(IReadOnlyDictionary<string, string> rows)
    {
        var amounts = new Dictionary<string, string>();
        if (FindByCulture(rows.GetValueOrDefault(CultureKey)) is { } current && current != this)
        {
            foreach (var key in AmountSettings.Keys)
            {
                if (decimal.TryParse(rows.GetValueOrDefault(key), NumberStyles.Number, CultureInfo.InvariantCulture, out var amount))
                {
                    amounts[key] = ConvertSetting(key, amount, current).ToString("0.######", CultureInfo.InvariantCulture);
                }
            }
        }

        return amounts;
    }

    /// <summary><paramref name="amount"/> of <paramref name="from"/> in this currency, rounded to one digit (0.04, 8, 600).</summary>
    public decimal RoundAmount(decimal amount, StoreCurrency from)
    {
        var value = amount * from.VndRate / VndRate;
        if (value <= 0)
        {
            return 0;
        }

        var unit = 1m;
        while (value / unit >= 10)
        {
            unit *= 10;
        }

        while (value / unit < 1)
        {
            unit /= 10;
        }

        return Math.Round(value / unit, MidpointRounding.AwayFromZero) * unit;
    }
}
