using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Module.Catalog.Models;
using VibeCommerce.Module.Catalog.Services;
using VibeCommerce.Module.Pricing.Models;

namespace VibeCommerce.Module.Pricing.Services;

/// <summary>The prices of the price lists that run now, for a customer.</summary>
public class PriceListPrices(
    IRepository<PriceListItem> itemRepository,
    IRepository<ProductLink> productLinkRepository,
    IHttpContextAccessor httpContextAccessor) : ICustomerPriceSource
{
    private readonly IRepository<PriceListItem> _itemRepository = itemRepository;
    private readonly IRepository<ProductLink> _productLinkRepository = productLinkRepository;
    private readonly IHttpContextAccessor _httpContextAccessor = httpContextAccessor;

    /// <summary>A list price of a wanted product: its own, or (<see cref="IsParent"/>) the one of the product it is a variant of.</summary>
    private sealed record Row(long PriceListId, long ProductId, decimal Price, bool IsParent);

    public CustomerPrices Load(long? customerId, IReadOnlyCollection<long> productIds) =>
        productIds.Count == 0 ? CustomerPrices.None : Pick(Query(customerId, productIds).ToList());

    public async Task<CustomerPrices> LoadAsync(long? customerId, IReadOnlyCollection<long> productIds) =>
        productIds.Count == 0 ? CustomerPrices.None : Pick(await Query(customerId, productIds).ToListAsync());

    public CustomerPrices LoadForShopper(IReadOnlyCollection<long> productIds)
    {
        // Guests belong to no group, so only who is signed in matters (and no guest account is created for a read).
        var id = _httpContextAccessor.HttpContext?.User.FindFirstValue(ClaimTypes.NameIdentifier);
        return Load(long.TryParse(id, out var customerId) ? customerId : null, productIds);
    }

    public IQueryable<long> ProductsOnPublicLists() => Running(null).Select(x => x.ProductId).Distinct();

    /// <summary>Items of the lists that run now and are for the customer (null = for everyone).</summary>
    private IQueryable<PriceListItem> Running(long? customerId)
    {
        var now = DateTimeOffset.UtcNow;
        var items = _itemRepository.Query()
            .Where(x => x.PriceList.IsActive && (x.PriceList.StartOn == null || x.PriceList.StartOn <= now) && (x.PriceList.EndOn == null || x.PriceList.EndOn > now));
        return customerId == null
            ? items.Where(x => x.PriceList.IsForEveryone)
            : items.Where(x => x.PriceList.IsForEveryone || x.PriceList.CustomerGroups.Any(g =>
                g.CustomerGroup.IsActive && !g.CustomerGroup.IsDeleted && g.CustomerGroup.Users.Any(u => u.UserId == customerId)));
    }

    private IQueryable<Row> Query(long? customerId, IReadOnlyCollection<long> productIds)
    {
        var items = Running(customerId);
        var own = items.Where(x => productIds.Contains(x.ProductId)).Select(x => new { x.PriceListId, x.ProductId, x.Price, IsParent = false });
        var fromParent = _productLinkRepository.Query()
            .Where(l => l.LinkType == ProductLinkType.Super && productIds.Contains(l.LinkedProductId))
            .Join(items, l => l.ProductId, x => x.ProductId, (l, x) => new { x.PriceListId, ProductId = l.LinkedProductId, x.Price, IsParent = true });
        return own.Concat(fromParent).Select(x => new Row(x.PriceListId, x.ProductId, x.Price, x.IsParent));
    }

    /// <summary>In each list a variant's own price wins over its parent's; between lists the lowest price wins.</summary>
    private static CustomerPrices Pick(List<Row> rows) => rows.Count == 0
        ? CustomerPrices.None
        : new CustomerPrices(rows
            .GroupBy(x => (x.PriceListId, x.ProductId))
            .Select(g => g.OrderBy(x => x.IsParent).First())
            .GroupBy(x => x.ProductId)
            .ToDictionary(g => g.Key, g => g.Min(x => x.Price)));
}
