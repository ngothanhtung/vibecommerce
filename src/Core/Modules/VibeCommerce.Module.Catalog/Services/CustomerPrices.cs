using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;

namespace VibeCommerce.Module.Catalog.Services;

/// <summary>
/// Prices one customer gets from price lists, by product id (a variant without a price of its own takes its parent's).
/// A product that is not in it is sold at its public price.
/// </summary>
public sealed class CustomerPrices(IReadOnlyDictionary<long, decimal> prices)
{
    /// <summary>No list price at all: everything is sold at its public price.</summary>
    public static readonly CustomerPrices None = new(new Dictionary<long, decimal>());

    private readonly IReadOnlyDictionary<long, decimal> _prices = prices;

    public decimal? this[long productId] => _prices.TryGetValue(productId, out var price) ? price : null;
}

/// <summary>Where list prices come from (price lists of the Pricing module).</summary>
public interface ICustomerPriceSource
{
    /// <summary>List prices now of the products for a customer; no customer = only the lists for everyone.</summary>
    CustomerPrices Load(long? customerId, IReadOnlyCollection<long> productIds);

    /// <inheritdoc cref="Load"/>
    Task<CustomerPrices> LoadAsync(long? customerId, IReadOnlyCollection<long> productIds);

    /// <summary>List prices now for who is browsing the store (a visitor who is not signed in: the lists for everyone).</summary>
    CustomerPrices LoadForShopper(IReadOnlyCollection<long> productIds);

    /// <summary>Products with a price now in a list for everyone, for "on sale" widgets.</summary>
    IQueryable<long> ProductsOnPublicLists();
}
