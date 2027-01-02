using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using VibeCommerce.Infrastructure;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Module.Catalog.Models;
using VibeCommerce.Module.Catalog.Services;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Core.Services;
using VibeCommerce.Module.Pricing.BackOffice.ViewModels;
using VibeCommerce.Module.Pricing.Models;

namespace VibeCommerce.Module.Pricing.BackOffice.Services;

/// <summary>Price lists: prices of chosen products for customer groups or for everyone, optionally for a limited time.</summary>
public interface IPriceListAdminService
{
    Task<IList<PriceListRow>> List();

    Task<PriceListDetail> Get(long id);

    Task<Result<long>> Create(PriceListForm form);

    Task<Result> Update(long id, PriceListForm form);

    Task<Result> Delete(long id);

    /// <summary>Products with their variants and prices, to add to a list (a variant's id stands for its product).</summary>
    Task<IList<PriceListProduct>> GetProducts(IReadOnlyCollection<long> ids);

    /// <summary>The lists that price the product or one of its variants.</summary>
    Task<IList<ProductPriceListRow>> ListForProduct(long productId);
}

public class PriceListAdminService(
    IRepository<PriceList> priceListRepository,
    IRepository<CustomerGroup> customerGroupRepository,
    IRepository<Product> productRepository,
    IRepository<ProductLink> productLinkRepository,
    IProductPricingService pricing,
    IMediaService mediaService) : IPriceListAdminService
{
    public const int MaxItems = 5000;

    private readonly IRepository<PriceList> _priceListRepository = priceListRepository;
    private readonly IRepository<CustomerGroup> _customerGroupRepository = customerGroupRepository;
    private readonly IRepository<Product> _productRepository = productRepository;
    private readonly IRepository<ProductLink> _productLinkRepository = productLinkRepository;
    private readonly IProductPricingService _pricing = pricing;
    private readonly IMediaService _mediaService = mediaService;

    public async Task<IList<PriceListRow>> List() =>
        await _priceListRepository.Query()
            .OrderByDescending(x => x.Id)
            .Select(x => new PriceListRow(x.Id, x.Name, x.IsActive, x.StartOn, x.EndOn, x.IsForEveryone,
                x.CustomerGroups.Where(g => !g.CustomerGroup.IsDeleted).Select(g => g.CustomerGroup.Name).ToList(),
                x.Items.Count))
            .ToListAsync();

    public async Task<PriceListDetail> Get(long id)
    {
        var form = await _priceListRepository.Query().Where(x => x.Id == id)
            .Select(x => new PriceListForm
            {
                Id = x.Id,
                Name = x.Name,
                Description = x.Description,
                IsActive = x.IsActive,
                StartOn = x.StartOn,
                EndOn = x.EndOn,
                IsForEveryone = x.IsForEveryone,
                CustomerGroupIds = x.CustomerGroups.Where(g => !g.CustomerGroup.IsDeleted).Select(g => g.CustomerGroupId).ToList(),
                Items = x.Items.Where(i => !i.Product.IsDeleted).OrderBy(i => i.Id).Select(i => new PriceListItemForm(i.ProductId, i.Price)).ToList()
            })
            .FirstOrDefaultAsync();
        return form == null ? null : new PriceListDetail(form, [.. await Products([.. form.Items.Select(x => x.ProductId)])]);
    }

    public async Task<Result<long>> Create(PriceListForm form)
    {
        if (await Validate(form) is { } error)
        {
            return Result.Fail<long>(error);
        }

        var list = new PriceList();
        Apply(form, list);
        _priceListRepository.Add(list);
        await _priceListRepository.SaveChangesAsync();
        await TouchProducts([.. list.Items.Select(x => x.ProductId)]);
        return Result.Ok(list.Id);
    }

    public async Task<Result> Update(long id, PriceListForm form)
    {
        var list = await _priceListRepository.Query().Include(x => x.CustomerGroups).Include(x => x.Items).AsSplitQuery().FirstOrDefaultAsync(x => x.Id == id);
        if (list == null)
        {
            return Result.Fail(ResultErrors.NotFound);
        }

        if (await Validate(form) is { } error)
        {
            return Result.Fail(error);
        }

        var before = list.Items.Select(x => x.ProductId).ToList();
        Apply(form, list);
        await _priceListRepository.SaveChangesAsync();
        await TouchProducts([.. before.Union(list.Items.Select(x => x.ProductId))]);
        return Result.Ok();
    }

    public async Task<Result> Delete(long id)
    {
        var list = await _priceListRepository.Query().Include(x => x.Items).FirstOrDefaultAsync(x => x.Id == id);
        if (list == null)
        {
            return Result.Fail(ResultErrors.NotFound);
        }

        var products = list.Items.Select(x => x.ProductId).ToList();
        _priceListRepository.Remove(list);
        await _priceListRepository.SaveChangesAsync();
        await TouchProducts(products);
        return Result.Ok();
    }

    public async Task<IList<PriceListProduct>> GetProducts(IReadOnlyCollection<long> ids) => await Products([.. ids.Distinct().Take(MaxItems)]);

    public async Task<IList<ProductPriceListRow>> ListForProduct(long productId)
    {
        var ids = await _productLinkRepository.Query()
            .Where(x => x.ProductId == productId && x.LinkType == ProductLinkType.Super && !x.LinkedProduct.IsDeleted)
            .Select(x => x.LinkedProductId).ToListAsync();
        // A variant is priced by its parent's price too.
        ids.AddRange(await _productLinkRepository.Query().Where(x => x.LinkedProductId == productId && x.LinkType == ProductLinkType.Super).Select(x => x.ProductId).ToListAsync());
        ids.Add(productId);
        return await _priceListRepository.Query()
            .Where(x => x.Items.Any(i => ids.Contains(i.ProductId)))
            .OrderByDescending(x => x.Id)
            .Select(x => new ProductPriceListRow(x.Id, x.Name, x.IsActive, x.StartOn, x.EndOn, x.IsForEveryone,
                x.CustomerGroups.Where(g => !g.CustomerGroup.IsDeleted).Select(g => g.CustomerGroup.Name).ToList(),
                x.Items.Where(i => ids.Contains(i.ProductId)).Min(i => i.Price),
                x.Items.Where(i => ids.Contains(i.ProductId)).Max(i => i.Price)))
            .ToListAsync();
    }

    /// <summary>Null when the form is valid, else the message for the admin.</summary>
    private async Task<string> Validate(PriceListForm form)
    {
        if (form.StartOn.HasValue && form.EndOn.HasValue && form.EndOn <= form.StartOn)
        {
            return "The end date must be after the start date.";
        }

        if (!form.IsForEveryone && form.CustomerGroupIds.Count == 0)
        {
            return "Pick at least one customer group, or apply it to everyone.";
        }

        var groupIds = form.CustomerGroupIds.Distinct().ToList();
        if (!form.IsForEveryone && await _customerGroupRepository.Query().CountAsync(x => groupIds.Contains(x.Id) && !x.IsDeleted) != groupIds.Count)
        {
            return "A customer group no longer exists. Pick the groups again.";
        }

        if (form.Items.Count > MaxItems)
        {
            return "A price list holds at most 5,000 prices. Split it into several lists.";
        }

        if (form.Items.Any(x => x.Price <= 0))
        {
            return "Prices on a price list must be greater than 0.";
        }

        var ids = form.Items.Select(x => x.ProductId).ToList();
        if (ids.Distinct().Count() != ids.Count)
        {
            return "A product has only one price on a price list.";
        }

        return await _productRepository.Query().CountAsync(x => ids.Contains(x.Id) && !x.IsDeleted) == ids.Count
            ? null
            : "A product no longer exists. Remove it from the price list.";
    }

    private static void Apply(PriceListForm form, PriceList list)
    {
        list.Name = form.Name.Trim();
        list.Description = string.IsNullOrWhiteSpace(form.Description) ? null : form.Description.Trim();
        list.IsActive = form.IsActive;
        list.StartOn = form.StartOn;
        list.EndOn = form.EndOn;
        list.IsForEveryone = form.IsForEveryone;
        list.LatestUpdatedOn = DateTimeOffset.UtcNow;

        var groups = form.IsForEveryone ? [] : form.CustomerGroupIds.ToHashSet();
        foreach (var removed in list.CustomerGroups.Where(x => !groups.Contains(x.CustomerGroupId)).ToList())
        {
            list.CustomerGroups.Remove(removed);
        }

        foreach (var id in groups.Where(id => list.CustomerGroups.All(x => x.CustomerGroupId != id)))
        {
            list.CustomerGroups.Add(new PriceListCustomerGroup { PriceList = list, CustomerGroupId = id });
        }

        var prices = form.Items.ToDictionary(x => x.ProductId, x => x.Price);
        foreach (var item in list.Items.ToList())
        {
            if (prices.Remove(item.ProductId, out var price))
            {
                item.Price = price;
            }
            else
            {
                list.Items.Remove(item);
            }
        }

        foreach (var (productId, price) in prices)
        {
            list.Items.Add(new PriceListItem { PriceList = list, ProductId = productId, Price = price });
        }
    }

    /// <summary>The cash registers fetch products changed since their last sync: a new list price is such a change.</summary>
    private async Task TouchProducts(IReadOnlyCollection<long> ids)
    {
        if (ids.Count > 0)
        {
            await _productRepository.Query().Where(x => ids.Contains(x.Id)).ExecuteUpdateAsync(s => s.SetProperty(x => x.LatestUpdatedOn, DateTimeOffset.UtcNow));
        }
    }

    private async Task<List<PriceListProduct>> Products(IReadOnlyCollection<long> ids)
    {
        if (ids.Count == 0)
        {
            return [];
        }

        var parents = await _productLinkRepository.Query()
            .Where(x => ids.Contains(x.LinkedProductId) && x.LinkType == ProductLinkType.Super)
            .Select(x => new { x.LinkedProductId, x.ProductId })
            .ToListAsync();
        var variantIds = parents.Select(x => x.LinkedProductId).ToHashSet();
        var productIds = ids.Where(x => !variantIds.Contains(x)).Concat(parents.Select(x => x.ProductId)).Distinct().ToList();

        var products = await _productRepository.Query().AsNoTracking().Include(x => x.ThumbnailImage)
            .Where(x => productIds.Contains(x.Id) && !x.IsDeleted)
            .OrderBy(x => x.Name).ThenBy(x => x.Id)
            .ToListAsync();
        var variants = (await _productLinkRepository.Query().AsNoTracking()
            .Where(x => productIds.Contains(x.ProductId) && x.LinkType == ProductLinkType.Super && !x.LinkedProduct.IsDeleted)
            .OrderBy(x => x.LinkedProductId)
            .Select(x => new { x.ProductId, Variant = x.LinkedProduct })
            .ToListAsync())
            .ToLookup(x => x.ProductId, x => x.Variant);

        decimal Selling(Product x) => _pricing.CalculateProductPrice(x, CustomerPrices.None).Price;
        return [.. products.Select(x => new PriceListProduct(x.Id, x.Name, x.Sku, x.IsPublished, _mediaService.GetThumbnailUrl(x.ThumbnailImage), x.Price, Selling(x),
            [.. variants[x.Id].Select(v => new PriceListVariant(v.Id, v.Name, v.Sku, v.Price, Selling(v)))]))];
    }
}
