using System.Collections.Generic;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Module.Core.Services;

namespace VibeCommerce.Module.Core.FrontStoreApi.Controllers;

/// <summary>Every page a client can show at /{slug} (published products, categories, brands, CMS pages, news), for its sitemap.xml.</summary>
[Route(Prefix + "/sitemap")]
public class SitemapApiController(ISitemapService sitemap) : StoreApiControllerBase
{
    private readonly ISitemapService _sitemap = sitemap;

    /// <summary>Every public address of the store, for a sitemap.</summary>
    [HttpGet]
    public Task<IList<SitemapEntry>> Get() => _sitemap.GetEntries();
}
