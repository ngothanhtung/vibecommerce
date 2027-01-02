using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Module.Cms.Models;
using VibeCommerce.Module.Core.FrontStoreApi.Sitemap;

namespace VibeCommerce.Module.Cms.FrontStoreApi.Sitemap;

public class CmsSitemapSource(IRepository<Page> pageRepository, IRepository<PageCategory> pageCategoryRepository) : ISitemapSource
{
    private readonly IRepository<Page> _pageRepository = pageRepository;
    private readonly IRepository<PageCategory> _pageCategoryRepository = pageCategoryRepository;

    public async Task<IEnumerable<SitemapEntry>> GetEntries()
    {
        var categories = await _pageCategoryRepository.Query().ToDictionaryAsync(x => x.Id);
        var pages = await _pageRepository.Query().Where(x => x.IsPublished && !x.IsDeleted).OrderBy(x => x.Id)
            .Select(x => new SitemapEntry(x.Slug, nameof(Page), x.LatestUpdatedOn)).ToListAsync();
        return [.. categories.Values.Where(x => IsVisible(x, categories)).OrderBy(x => x.Id).Select(x => new SitemapEntry(x.Slug, nameof(PageCategory), null)), .. pages];
    }

    /// <summary>A hidden category hides its subcategories (parents never form a cycle).</summary>
    private static bool IsVisible(PageCategory category, Dictionary<long, PageCategory> all)
    {
        for (var current = category; current != null; current = current.ParentId is { } parentId ? all.GetValueOrDefault(parentId) : null)
        {
            if (!current.IsPublished)
            {
                return false;
            }
        }

        return true;
    }
}
