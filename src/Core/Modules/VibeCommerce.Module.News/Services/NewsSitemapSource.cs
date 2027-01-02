using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Module.Core.FrontStoreApi.Sitemap;
using VibeCommerce.Module.News.Models;

namespace VibeCommerce.Module.News.FrontStoreApi.Sitemap;

public class NewsSitemapSource(IRepository<NewsItem> newsItemRepository, IRepository<NewsCategory> newsCategoryRepository) : ISitemapSource
{
    private readonly IRepository<NewsItem> _newsItemRepository = newsItemRepository;
    private readonly IRepository<NewsCategory> _newsCategoryRepository = newsCategoryRepository;

    public async Task<IEnumerable<SitemapEntry>> GetEntries() =>
    [
        .. await _newsCategoryRepository.Query().Where(x => x.IsPublished && !x.IsDeleted).OrderBy(x => x.Id)
            .Select(x => new SitemapEntry(x.Slug, nameof(NewsCategory), null)).ToListAsync(),
        .. await _newsItemRepository.Query().Where(x => x.IsPublished && !x.IsDeleted).OrderByDescending(x => x.Id)
            .Select(x => new SitemapEntry(x.Slug, nameof(NewsItem), x.LatestUpdatedOn)).ToListAsync()
    ];
}
