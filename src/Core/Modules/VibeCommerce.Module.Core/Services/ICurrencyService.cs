using System.Globalization;
using VibeCommerce.Module.Core.Data;

namespace VibeCommerce.Module.Core.Services;

public interface ICurrencyService
{
    /// <summary>Culture of the currency the store charges in.</summary>
    CultureInfo CurrencyCulture { get; }

    /// <summary>An amount as it is charged: orders, emails, payments, portals, back office.</summary>
    string FormatCurrency(decimal value);

    /// <summary>
    /// The currency the current shopper sees prices in. The store's own until a storefront host calls <see cref="SetDisplay"/>
    /// (so also in the back office and the cash register).
    /// </summary>
    DisplayCurrency Display { get; }

    /// <summary>Currencies the shopper can pick, the store's first.</summary>
    StoreCurrencies Currencies { get; }

    /// <summary>A price to look at (catalog, cart, checkout), converted into <see cref="Display"/>.</summary>
    string FormatPrice(decimal value);

    /// <summary>Picks the shopper's currency for this request: their choice when shoppers can use it, else their language's, else the store's.</summary>
    void SetDisplay(string code, string cultureId);
}
