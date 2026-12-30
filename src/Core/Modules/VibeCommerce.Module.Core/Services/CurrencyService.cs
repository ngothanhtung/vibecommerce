using System.Globalization;
using Microsoft.Extensions.Configuration;
using VibeCommerce.Module.Core.Data;

namespace VibeCommerce.Module.Core.Services;

public class CurrencyService : ICurrencyService
{
    private readonly IConfiguration _config;
    private StoreCurrencies _currencies;
    private DisplayCurrency _display;

    public CurrencyService(IConfiguration config)
    {
        _config = config;
        var currencyCulture = _config.GetValue<string>("Global.CurrencyCulture");
        CurrencyCulture = new CultureInfo(currencyCulture);
    }

    public CultureInfo CurrencyCulture { get; }

    public StoreCurrencies Currencies => _currencies ??= StoreCurrencies.Read(_config);

    public DisplayCurrency Display => _display ?? Currencies.Store;

    public string FormatCurrency(decimal value)
    {
        var decimalPlace = _config.GetValue<int>("Global.CurrencyDecimalPlace");
        return value.ToString($"C{decimalPlace}", CurrencyCulture);
    }

    public string FormatPrice(decimal value) => Display.IsStore ? FormatCurrency(value) : Display.Format(value);

    public void SetDisplay(string code, string cultureId) => _display = Currencies.Resolve(code, cultureId);
}
