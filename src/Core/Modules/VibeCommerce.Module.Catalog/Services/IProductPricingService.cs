using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using VibeCommerce.Module.Catalog.Models;
using VibeCommerce.Module.Catalog.ViewModels;

namespace VibeCommerce.Module.Catalog.Services;

/// <summary>
/// The selling price of a product now: the lowest of its price, its special price while it runs and the customer's
/// price lists. Load the list prices of every product of a page or cart at once, then calculate each one.
/// </summary>
public interface IProductPricingService
{
    /// <summary>List prices of a customer (the one who buys, not who is signed in); null = the lists for everyone.</summary>
    Task<CustomerPrices> GetCustomerPrices(long? customerId, IEnumerable<long> productIds);

    /// <summary>List prices of who is browsing the store.</summary>
    CustomerPrices GetShopperPrices(IEnumerable<long> productIds);

    CalculatedProductPrice CalculateProductPrice(ProductThumbnail productThumbnail, CustomerPrices customerPrices);

    CalculatedProductPrice CalculateProductPrice(Product product, CustomerPrices customerPrices);

    CalculatedProductPrice CalculateProductPrice(decimal price, decimal? oldPrice, decimal? specialPrice, DateTimeOffset? specialPriceStart, DateTimeOffset? specialPriceEnd, decimal? customerPrice);
}
