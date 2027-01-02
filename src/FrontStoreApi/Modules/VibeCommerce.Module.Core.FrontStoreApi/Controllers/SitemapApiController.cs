using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Module.Core.FrontStoreApi.Sitemap;

namespace VibeCommerce.Module.Core.FrontStoreApi.Controllers;

/// <summary>Every page a client can show at /{slug} (published products, categories, brands, CMS pages, news), for its sitemap.xml.</summary>
[Route(Prefix + "/sitemap")]
public class SitemapApiController(IEnumerable<ISitemapSource> sources) : StoreApiControllerBase
{
    private readonly IEnumerable<ISitemapSource> _sources = sources;

    /// <summary>Every public address of the store, for a sitemap.</summary>
    [HttpGet]
    public async Task<IList<SitemapEntry>> Get()
    {
        var entries = new List<SitemapEntry>();
        foreach (var source in _sources)
        {
            entries.AddRange(await source.GetEntries());
        }

        return [.. entries.Where(x => !string.IsNullOrEmpty(x.Slug)).DistinctBy(x => x.Slug)];
    }
}
