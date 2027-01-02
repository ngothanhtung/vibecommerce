using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Module.Catalog.FrontStore.Services;
using VibeCommerce.Module.Catalog.FrontStoreApi.ViewModels;
using VibeCommerce.Module.Core.FrontStoreApi.Controllers;

namespace VibeCommerce.Module.Catalog.FrontStoreApi.Controllers;

/// <summary>Prices of the signed-in shopper.</summary>
[Authorize]
[Route(Prefix + "/me/prices")]
public class OwnPricesApiController(IStoreCatalogService storeCatalogService) : StoreApiControllerBase
{
    private const int MaxProducts = 200;

    private readonly IStoreCatalogService _storeCatalogService = storeCatalogService;

    /// <summary>
    /// The shopper's own lower prices. Of the given products and variations (ids, comma-separated, at most 200), only those
    /// sold to this shopper below the public price, for pages that are cached with public prices.
    /// </summary>
    [HttpGet]
    [ProducesResponseType<IEnumerable<OwnPriceDto>>(StatusCodes.Status200OK)]
    public async Task<ActionResult<IEnumerable<OwnPriceDto>>> Get([FromQuery] string products)
    {
        var ids = (products ?? string.Empty).Split(',')
            .Select(x => long.TryParse(x, NumberStyles.None, CultureInfo.InvariantCulture, out var id) ? id : 0)
            .Where(id => id > 0)
            .Distinct()
            .Take(MaxProducts)
            .ToList();
        var prices = await _storeCatalogService.GetOwnPrices(ids);
        return prices.Select(x => new OwnPriceDto { ProductId = x.Key, Price = CatalogApiMapper.Price(x.Value) }).ToList();
    }
}
