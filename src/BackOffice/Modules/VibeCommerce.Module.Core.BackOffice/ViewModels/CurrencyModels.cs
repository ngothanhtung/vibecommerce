using System.Collections.Generic;

namespace VibeCommerce.Module.Core.BackOffice.ViewModels;

/// <param name="StoreCode">What the store charges in; the rates below are per unit of it.</param>
public record CurrencySettingsVm(string StoreCode, IReadOnlyList<CurrencyRow> Currencies, IReadOnlyList<LanguageCurrencyRow> Languages);

/// <param name="Rate">Units of this currency per unit of the store's.</param>
/// <param name="RoundTo">Converted prices are rounded to a multiple of this; 0 = to the currency's decimals.</param>
/// <param name="Symbol">Written instead of the usual symbol, which would read as another currency; null = the usual one.</param>
/// <param name="IsReferenceRate">No rate was ever saved: this one only gives an idea.</param>
public record CurrencyRow(string Code, string Culture, int DecimalPlaces, bool IsStore, bool IsEnabled, decimal Rate, decimal RoundTo, bool IsReferenceRate, string Symbol);

/// <param name="CurrencyCode">What shoppers of this language start with; null = the store's currency.</param>
public record LanguageCurrencyRow(string Id, string Name, string CurrencyCode);

public class CurrencySettingsForm
{
    /// <summary>The store currency the rates were typed against.</summary>
    public string StoreCode { get; set; }

    public IList<CurrencyForm> Currencies { get; set; } = [];

    public IList<LanguageCurrencyForm> Languages { get; set; } = [];
}

public class CurrencyForm
{
    public string Code { get; set; }

    public bool IsEnabled { get; set; }

    public decimal Rate { get; set; }

    public decimal RoundTo { get; set; }
}

public class LanguageCurrencyForm
{
    public string Id { get; set; }

    public string CurrencyCode { get; set; }
}
