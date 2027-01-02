using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Module.Catalog.Models;
using VibeCommerce.Module.Core.Services;

namespace VibeCommerce.Module.Catalog.Services;

public class ProductService(IRepository<Product> productRepository, IEntityService entityService) : IProductService
{
    private const string ProductEntityTypeId = nameof(Product);

    private readonly IRepository<Product> _productRepository = productRepository;
    private readonly IEntityService _entityService = entityService;

    public async Task Create(Product product)
    {
        using var transaction = _productRepository.BeginTransaction();
        product.Slug = _entityService.ToSafeSlug(product.Slug, product.Id, ProductEntityTypeId);
        _productRepository.Add(product);
        await _productRepository.SaveChangesAsync();

        _entityService.Add(product.Name, product.Slug, product.Id, ProductEntityTypeId);
        await _productRepository.SaveChangesAsync();

        transaction.Commit();
    }

    public async Task Update(Product product)
    {
        var slug = _entityService.Get(product.Id, ProductEntityTypeId);
        if (product.IsVisibleIndividually)
        {
            product.Slug = _entityService.ToSafeSlug(product.Slug, product.Id, ProductEntityTypeId);
            if (slug != null)
            {
                _entityService.Update(product.Name, product.Slug, product.Id, ProductEntityTypeId);
            }
            else
            {
                _entityService.Add(product.Name, product.Slug, product.Id, ProductEntityTypeId);
            }
        }
        else
        {
            if (slug != null)
            {
                await _entityService.Remove(product.Id, ProductEntityTypeId);
            }
        }
        await _productRepository.SaveChangesAsync();
    }

    public async Task Delete(Product product)
    {
        product.IsDeleted = true;
        await _entityService.Remove(product.Id, ProductEntityTypeId);
        await _productRepository.SaveChangesAsync();
    }

    public async Task SaveAll(IReadOnlyList<Product> products)
    {
        // Variants have no page, so no slug of their own.
        var pages = products.Where(x => x.IsVisibleIndividually).ToList();
        var slugs = await _entityService.ToSafeSlugs([.. pages.Select(x => (x.Id, x.Slug))], ProductEntityTypeId);
        for (var i = 0; i < pages.Count; i++)
        {
            pages[i].Slug = slugs[i];
        }

        using var transaction = _productRepository.BeginTransaction();
        _productRepository.AddRange(products.Where(x => x.Id == 0));
        await _productRepository.SaveChangesAsync();

        await _entityService.SetAll([.. pages.Select(x => (x.Id, x.Name, x.Slug))], ProductEntityTypeId);
        await _productRepository.SaveChangesAsync();
        transaction.Commit();
    }
}
