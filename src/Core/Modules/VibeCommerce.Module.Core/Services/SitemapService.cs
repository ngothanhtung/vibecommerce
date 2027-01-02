using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;

namespace VibeCommerce.Module.Core.Services;

/// <summary>Published pages of one module, for the sitemaps of the storefronts; registered by the module owning them.</summary>
public interface ISitemapSource
{
    Task<IEnumerable<SitemapEntry>> GetEntries();
}

/// <param name="Slug">The page is at "/{slug}" in every language.</param>
/// <param name="Type">What it shows, as in <c>GET store/v1/slugs/{slug}</c>.</param>
/// <param name="UpdatedOn">Last edit, when it is known.</param>
public record SitemapEntry(string Slug, string Type, DateTimeOffset? UpdatedOn);

/// <summary>Every page a shopper can open at /{slug}: published products, categories, brands, CMS pages, news.</summary>
public interface ISitemapService
{
    Task<IList<SitemapEntry>> GetEntries();
}

public class SitemapService(IEnumerable<ISitemapSource> sources) : ISitemapService
{
    private readonly IEnumerable<ISitemapSource> _sources = sources;

    public async Task<IList<SitemapEntry>> GetEntries()
    {
        var entries = new List<SitemapEntry>();
        foreach (var source in _sources)
        {
            entries.AddRange(await source.GetEntries());
        }

        return [.. entries.Where(x => !string.IsNullOrEmpty(x.Slug)).DistinctBy(x => x.Slug)];
    }
}
