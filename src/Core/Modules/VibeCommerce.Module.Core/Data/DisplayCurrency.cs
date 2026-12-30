using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using Microsoft.Extensions.Configuration;

namespace VibeCommerce.Module.Core.Data;

/// <summary>A currency shoppers can see prices in. Orders are always charged in the store's currency.</summary>
/// <param name="Rate">Units of this currency per unit of the store's currency.</param>
/// <param name="RoundTo">Converted prices are rounded to a multiple of this; 0 = to the currency's decimals.</param>
/// <param name="IsStore">The store's own currency: nothing is converted.</param>
public sealed record DisplayCurrency(string Code, string Culture, int DecimalPlaces, decimal Rate, decimal RoundTo, bool IsStore)
{
    public decimal Convert(decimal storeAmount)
    {
        if (IsStore || storeAmount == 0)
        {
            return storeAmount;
        }

        var step = RoundTo > 0 ? RoundTo : Unit(DecimalPlaces);
        var amount = Math.Round(storeAmount * Rate / step, MidpointRounding.AwayFromZero) * step;
        return amount == 0 ? Math.Sign(storeAmount) * step : amount; // something that costs money never shows as free
    }

    /// <summary>
    /// Replaces the currency's usual symbol where that would read as another currency ("$" of Australia as US dollars);
    /// null = the usual one.
    /// </summary>
    public string Symbol { get; init; }

    /// <summary>An amount of the store's currency, converted and written in this currency.</summary>
    public string Format(decimal storeAmount)
    {
        var format = CultureInfo.GetCultureInfo(Culture).NumberFormat;
        if (Symbol != null)
        {
            format = (NumberFormatInfo)format.Clone();
            format.CurrencySymbol = Symbol;
        }

        return Convert(storeAmount).ToString($"C{DecimalPlaces}", format);
    }

    /// <summary>An order's amount as its shopper saw it, at the rate kept with the order; null when they saw the store's currency.</summary>
    public static string FormatAt(string code, decimal? rate, decimal storeAmount) =>
        rate > 0 && StoreCurrency.FindByCode(code) is { } currency
            ? new DisplayCurrency(currency.Code, currency.Culture, currency.DecimalPlaces, rate.Value, 0, false) { Symbol = SymbolOf(currency.Code, null) }.Format(storeAmount)
            : null;

    /// <summary>The <see cref="Symbol"/> of a currency shown in a store that charges in <paramref name="storeCode"/>.</summary>
    public static string SymbolOf(string code, string storeCode) => (code, storeCode) switch
    {
        ("AUD", _) => "A$",
        ("SGD", _) => "S$",
        ("CNY", _) => "CN¥",
        ("USD", "AUD" or "SGD") => "US$",
        ("JPY", "CNY") => "JP¥",
        _ => null
    };

    private static decimal Unit(int decimals)
    {
        var unit = 1m;
        for (var i = 0; i < decimals; i++)
        {
            unit /= 10;
        }

        return unit;
    }
}

/// <summary>
/// The currencies of the store, from the settings <c>Currencies.*</c> (admin "Hệ thống > Tiền tệ"): the one it charges in
/// (<c>Global.CurrencyCulture</c>) and the others with their rates. Rates are kept relative to the currency the store had
/// when they were saved, so they stay right when the store changes its currency.
/// </summary>
public sealed class StoreCurrencies
{
    public const string EnabledKey = "Currencies.Enabled";
    public const string RateBaseKey = "Currencies.RateBase";
    public const string RatePrefix = "Currencies.Rate.";
    public const string RoundToPrefix = "Currencies.RoundTo.";
    public const string LanguagePrefix = "Currencies.Language.";

    private readonly IConfiguration _configuration;

    private StoreCurrencies(IConfiguration configuration)
    {
        _configuration = configuration;
        var culture = configuration[StoreCurrency.CultureKey] ?? StoreCurrency.Vnd.Culture;
        var known = StoreCurrency.FindByCulture(culture);
        Store = new DisplayCurrency(known?.Code ?? CodeOf(culture), culture, configuration.GetValue(StoreCurrency.DecimalPlacesKey, 0), 1, 0, true);
        // Without a known currency there is no rate to start from: the store only shows its own.
        All = known == null ? [Store] : [Store, .. StoreCurrency.All.Where(x => x != known).Select(x => new DisplayCurrency(x.Code, x.Culture, x.DecimalPlaces, Rate(known, x), Number(RoundToPrefix + x.Code) ?? 0, false) { Symbol = DisplayCurrency.SymbolOf(x.Code, known.Code) })];
        var enabled = (configuration[EnabledKey] ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        Enabled = [.. All.Where(x => x.IsStore || enabled.Contains(x.Code, StringComparer.OrdinalIgnoreCase))];
    }

    public static StoreCurrencies Read(IConfiguration configuration) => new(configuration);

    /// <summary>What the store charges in.</summary>
    public DisplayCurrency Store { get; }

    /// <summary>Every supported currency, the store's first.</summary>
    public IReadOnlyList<DisplayCurrency> All { get; }

    /// <summary>What shoppers can pick, the store's first. With one, the storefronts show no picker.</summary>
    public IReadOnlyList<DisplayCurrency> Enabled { get; }

    /// <summary>The shopper's pick, else the currency of their language, else the store's.</summary>
    public DisplayCurrency Resolve(string code, string cultureId) => Find(code) ?? OfLanguage(cultureId) ?? Store;

    /// <summary>The currency a language starts with; null = the store's.</summary>
    public DisplayCurrency OfLanguage(string cultureId) => string.IsNullOrEmpty(cultureId) ? null : Find(_configuration[LanguagePrefix + cultureId]);

    private DisplayCurrency Find(string code) => Enabled.FirstOrDefault(x => string.Equals(x.Code, code, StringComparison.OrdinalIgnoreCase));

    private decimal Rate(StoreCurrency store, StoreCurrency other)
    {
        var rateBase = _configuration[RateBaseKey];
        decimal? Saved(StoreCurrency x) => string.Equals(x.Code, rateBase, StringComparison.OrdinalIgnoreCase) ? 1 : Number(RatePrefix + x.Code);
        return Saved(store) is > 0 and var from && Saved(other) is > 0 and var to ? to / from : store.VndRate / other.VndRate;
    }

    private decimal? Number(string key) =>
        decimal.TryParse(_configuration[key], NumberStyles.Number, CultureInfo.InvariantCulture, out var value) && value > 0 ? value : null;

    private static string CodeOf(string culture)
    {
        try
        {
            return new RegionInfo(culture).ISOCurrencySymbol;
        }
        catch (ArgumentException)
        {
            return null; // neutral culture: no region, no currency code
        }
    }
}
