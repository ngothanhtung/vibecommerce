using System;
using System.Collections.Generic;
using System.Threading.Tasks;

namespace VibeCommerce.Module.Core.FrontStoreApi.Sitemap;

/// <summary>Published pages of one module for <c>GET store/v1/sitemap</c>; registered by the module owning them.</summary>
public interface ISitemapSource
{
    Task<IEnumerable<SitemapEntry>> GetEntries();
}

/// <param name="Slug">The page is at "/{slug}" in every language.</param>
/// <param name="Type">What it shows, as in <c>GET store/v1/slugs/{slug}</c>.</param>
/// <param name="UpdatedOn">Last edit, when it is known.</param>
public record SitemapEntry(string Slug, string Type, DateTimeOffset? UpdatedOn);
