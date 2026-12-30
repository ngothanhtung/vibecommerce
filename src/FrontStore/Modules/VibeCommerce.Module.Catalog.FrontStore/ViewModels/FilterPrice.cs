using System;
using System.Text.Json;
using VibeCommerce.Module.Core.Data;

namespace VibeCommerce.Module.Catalog.FrontStore.ViewModels;

public class FilterPrice
{
    public decimal MaxPrice { get; set; }

    public decimal MinPrice { get; set; }

    /// <summary>
    /// "priceSetting" of the page's #product-filter-data (product-filter.js): whole amounts in the store's currency, which is
    /// what the query filters by, and how to write them in the shopper's currency.
    /// </summary>
    public string ToSliderJson(decimal? currentMin, decimal? currentMax, DisplayCurrency currency) => JsonSerializer.Serialize(new
    {
        min = Math.Floor(MinPrice),
        max = Math.Ceiling(MaxPrice),
        currentMin = Math.Floor(currentMin ?? MinPrice),
        currentMax = Math.Ceiling(currentMax ?? MaxPrice),
        currency = new { code = currency.Code, culture = currency.Culture, decimals = currency.IsStore ? 0 : currency.DecimalPlaces, rate = currency.Rate, symbol = currency.Symbol }
    });
}
