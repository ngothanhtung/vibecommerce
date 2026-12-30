using System.Linq;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Configuration;
using VibeCommerce.Infrastructure;
using VibeCommerce.Module.Core.Services;

namespace VibeCommerce.Module.Core.FrontStoreApi.Controllers;

/// <summary>Store-wide settings a client needs before rendering: languages, currency, time zone, theme.</summary>
[Route(Prefix + "/store")]
public class StoreInfoApiController(ICurrencyService currencyService, IConfiguration configuration) : StoreApiControllerBase
{
    private readonly ICurrencyService _currencyService = currencyService;
    private readonly IConfiguration _configuration = configuration;

    [HttpGet]
    public IActionResult Get()
    {
        var currencies = _currencyService.Currencies;
        return Ok(new
        {
            DefaultCulture = GlobalConfiguration.DefaultCulture,
            Cultures = GlobalConfiguration.Cultures.Where(c => c.IsEnabled).Select(c => new
            {
                c.Id,
                c.Name,
                // The currency this language starts with, when the shopper has not picked one (null = the store's).
                Currency = currencies.OfLanguage(c.Id)?.Code
            }),
            // What the store charges in: every number of this API is in it.
            Currency = new
            {
                currencies.Store.Culture,
                currencies.Store.Code,
                currencies.Store.DecimalPlaces
            },
            // What shoppers can see prices in, the store's first: send the code as X-Currency (or ?currency=) and the
            // ...Text fields of the catalog, cart and checkout come converted. rate = units per unit of the store's currency;
            // symbol = write it instead of the usual one, which would read as another currency ("$" of Australia).
            Currencies = currencies.Enabled.Select(c => new { c.Code, c.Culture, c.DecimalPlaces, c.Rate, c.RoundTo, c.Symbol }),
            TimeZone = _configuration.GetValue<string>("Global.TimeZoneId") ?? StoreTime.DefaultTimeZoneId,
            // The storefront theme picked in the back office: a client may take its colours from it.
            Theme = _configuration["Theme"],
            StorefrontUrl = _configuration["FrontStore:BaseUrl"]
        });
    }
}
