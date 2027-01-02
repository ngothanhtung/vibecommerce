using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using VibeCommerce.Infrastructure;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Infrastructure.Json;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Infrastructure.Web.SmartTable;
using VibeCommerce.Module.Catalog.BackOffice.ViewModels;
using VibeCommerce.Module.Catalog.Models;
using VibeCommerce.Module.Catalog.Services;
using VibeCommerce.Module.Catalog.ViewModels;
using VibeCommerce.Module.Core.BackOffice.Services;
using VibeCommerce.Module.Core.BackOffice.ViewModels;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Core.Services;

namespace VibeCommerce.Module.Catalog.BackOffice.Services;
/// <summary>Bulk price editing of simple products (each change is kept in the price history). Vendors only edit their own.</summary>
public interface IProductPriceAdminService
{
    Task<SmartTableResult<ProductPriceListItem>> GetGrid(SmartTableParam param);

    /// <summary>Saves every change or, when one of them is not valid, none.</summary>
    Task<Result> Update(IList<ProductPriceItemForm> items);
}

public class ProductPriceAdminService(IRepository<Product> productRepository, IBackOfficeContext backOffice) : IProductPriceAdminService
{
    private readonly IRepository<Product> _productRepository = productRepository;
    private readonly IBackOfficeContext _backOffice = backOffice;

    public async Task<SmartTableResult<ProductPriceListItem>> GetGrid(SmartTableParam param)
    {
        var query = _productRepository.Query().Where(x => !x.HasOptions && !x.IsDeleted);

        var search = param.ReadFilter<ProductPriceGridSearch>();
        if (!string.IsNullOrWhiteSpace(search.Search))
        {
            query = query.WhereContainsTextInAny(search.Search.Trim(), x => x.Name, x => x.Sku, x => x.Gtin);
        }

        return query.ToSmartTableResult(param,
            x => new ProductPriceListItem(x.Id, x.Name, x.Sku, x.Slug, x.Price, x.OldPrice, x.SpecialPrice, x.SpecialPriceStart, x.SpecialPriceEnd));
    }

    public async Task<Result> Update(IList<ProductPriceItemForm> items)
    {
        if (items.Any(x => x.NewPrice < 0 || x.NewOldPrice < 0))
        {
            return Result.Fail("A price cannot be negative.");
        }

        var changes = items.Where(x => x.NewOldPrice.HasValue || x.NewPrice.HasValue || x.ClearOldPrice).ToList();
        var ids = changes.Select(x => x.Id).ToList();
        var products = await _productRepository.Query().Where(x => ids.Contains(x.Id) && !x.HasOptions && !x.IsDeleted).ToDictionaryAsync(x => x.Id);
        var currentUser = await _backOffice.GetUser();
        foreach (var item in changes)
        {
            if (!products.TryGetValue(item.Id, out var product))
            {
                return Result.Fail("A product no longer exists. Reload the page.");
            }

            var history = new ProductPriceHistory
            {
                Product = product,
                CreatedBy = currentUser,
                OldPrice = product.OldPrice,
                Price = product.Price,
                SpecialPrice = product.SpecialPrice,
                SpecialPriceStart = product.SpecialPriceStart,
                SpecialPriceEnd = product.SpecialPriceEnd
            };

            if (item.NewOldPrice.HasValue || item.ClearOldPrice)
            {
                product.OldPrice = history.OldPrice = item.NewOldPrice;
            }

            if (item.NewPrice.HasValue)
            {
                product.Price = item.NewPrice.Value;
                history.Price = item.NewPrice.Value;
            }

            product.LatestUpdatedOn = DateTimeOffset.UtcNow;
            product.PriceHistories.Add(history);
        }

        await _productRepository.SaveChangesAsync();
        return Result.Ok();
    }
}
