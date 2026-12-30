using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Module.Catalog.Models;
using VibeCommerce.Module.Core.FrontStoreApi.Sitemap;

namespace VibeCommerce.Module.Catalog.FrontStoreApi.Sitemap;

public class CatalogSitemapSource(IRepository<Product> productRepository, IRepository<Category> categoryRepository, IRepository<Brand> brandRepository) : ISitemapSource
{
    private readonly IRepository<Product> _productRepository = productRepository;
    private readonly IRepository<Category> _categoryRepository = categoryRepository;
    private readonly IRepository<Brand> _brandRepository = brandRepository;

    public async Task<IEnumerable<SitemapEntry>> GetEntries() =>
    [
        .. await _categoryRepository.Query().Where(x => x.IsPublished && !x.IsDeleted).OrderByDescending(x => x.DisplayOrder).ThenBy(x => x.Id)
            .Select(x => new SitemapEntry(x.Slug, nameof(Category), null)).ToListAsync(),
        .. await _brandRepository.Query().Where(x => x.IsPublished && !x.IsDeleted).OrderBy(x => x.Id)
            .Select(x => new SitemapEntry(x.Slug, nameof(Brand), null)).ToListAsync(),
        .. await _productRepository.Query().Where(x => x.IsPublished && x.IsVisibleIndividually && !x.IsDeleted).OrderByDescending(x => x.Id)
            .Select(x => new SitemapEntry(x.Slug, nameof(Product), x.LatestUpdatedOn)).ToListAsync()
    ];
}
