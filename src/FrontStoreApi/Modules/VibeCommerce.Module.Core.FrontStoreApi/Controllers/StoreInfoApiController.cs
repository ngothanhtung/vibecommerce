using System.Collections.Generic;
using System.Linq;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Configuration;
using Microsoft.AspNetCore.Http;
using VibeCommerce.Infrastructure;
using VibeCommerce.Module.Core.Services;

namespace VibeCommerce.Module.Core.FrontStoreApi.Controllers;

/// <summary>Store-wide settings a client needs before rendering: languages, currency, time zone, theme.</summary>
[Route(Prefix + "/store")]
public class StoreInfoApiController(ICurrencyService currencyService, IConfiguration configuration) : StoreApiControllerBase
{
    private readonly ICurrencyService _currencyService = currencyService;
    private readonly IConfiguration _configuration = configuration;

    public class StoreInfoCultureDto
    {
        public string Id { get; set; }

        public string Name { get; set; }

        /// <summary>The currency this language starts with, when the shopper has not picked one (null = the store's).</summary>
        public string Currency { get; set; }
    }

    public class StoreInfoCurrencyDto
    {
        public string Culture { get; set; }

        public string Code { get; set; }

        public int DecimalPlaces { get; set; }
    }

    public class StoreInfoDisplayCurrencyDto
    {
        public string Code { get; set; }

        public string Culture { get; set; }

        public int DecimalPlaces { get; set; }

        public decimal Rate { get; set; }

        public decimal RoundTo { get; set; }

        public string Symbol { get; set; }
    }

    public class StoreInfoDto
    {
        public string DefaultCulture { get; set; }

        public IEnumerable<StoreInfoCultureDto> Cultures { get; set; }

        /// <summary>What the store charges in: every number of this API is in it.</summary>
        public StoreInfoCurrencyDto Currency { get; set; }

        /// <summary>What shoppers can see prices in, the store's first: send the code as X-Currency (or ?currency=) and the ...Text fields of the catalog, cart and checkout come converted. rate = units per unit of the store's currency; symbol = write it instead of the usual one, which would read as another currency ("$" of Australia).</summary>
        public IEnumerable<StoreInfoDisplayCurrencyDto> Currencies { get; set; }

        public string TimeZone { get; set; }

        /// <summary>The storefront theme picked in the back office: a client may take its colours from it.</summary>
        public string Theme { get; set; }

        public string StorefrontUrl { get; set; }
    }

    /// <summary>Languages, currencies, time zone and theme of the store.</summary>
    [HttpGet]
    [ProducesResponseType<StoreInfoDto>(StatusCodes.Status200OK)]
    public IActionResult Get()
    {
        var currencies = _currencyService.Currencies;
        return Ok(new StoreInfoDto
        {
            DefaultCulture = GlobalConfiguration.DefaultCulture,
            Cultures = GlobalConfiguration.Cultures.Where(c => c.IsEnabled).Select(c => new StoreInfoCultureDto
            {
                Id = c.Id,
                Name = c.Name,
                Currency = currencies.OfLanguage(c.Id)?.Code
            }),
            Currency = new StoreInfoCurrencyDto
            {
                Culture = currencies.Store.Culture,
                Code = currencies.Store.Code,
                DecimalPlaces = currencies.Store.DecimalPlaces
            },
            // What shoppers can see prices in, the store's first: send the code as X-Currency (or ?currency=) and the
            // ...Text fields of the catalog, cart and checkout come converted. rate = units per unit of the store's currency;
            // symbol = write it instead of the usual one, which would read as another currency ("$" of Australia).
            Currencies = currencies.Enabled.Select(c => new StoreInfoDisplayCurrencyDto { Code = c.Code, Culture = c.Culture, DecimalPlaces = c.DecimalPlaces, Rate = c.Rate, RoundTo = c.RoundTo, Symbol = c.Symbol }),
            TimeZone = _configuration.GetValue<string>("Global.TimeZoneId") ?? StoreTime.DefaultTimeZoneId,
            Theme = _configuration["Theme"],
            StorefrontUrl = _configuration["FrontStore:BaseUrl"]
        });
    }
}
