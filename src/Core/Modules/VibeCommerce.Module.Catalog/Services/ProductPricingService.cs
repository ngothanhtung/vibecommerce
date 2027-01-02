using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using VibeCommerce.Module.Catalog.Models;
using VibeCommerce.Module.Catalog.ViewModels;
using VibeCommerce.Module.Core.Services;

namespace VibeCommerce.Module.Catalog.Services;

public class ProductPricingService(ICurrencyService currencyService, IEnumerable<ICustomerPriceSource> customerPriceSources) : IProductPricingService
{
    private readonly ICurrencyService _currencyService = currencyService;
    private readonly ICustomerPriceSource _customerPrices = customerPriceSources.FirstOrDefault();

    public async Task<CustomerPrices> GetCustomerPrices(long? customerId, IEnumerable<long> productIds)
    {
        var ids = productIds.Distinct().ToList();
        return _customerPrices == null || ids.Count == 0 ? CustomerPrices.None : await _customerPrices.LoadAsync(customerId, ids);
    }

    public CustomerPrices GetShopperPrices(IEnumerable<long> productIds)
    {
        var ids = productIds.Distinct().ToList();
        return _customerPrices == null || ids.Count == 0 ? CustomerPrices.None : _customerPrices.LoadForShopper(ids);
    }

    public CalculatedProductPrice CalculateProductPrice(ProductThumbnail productThumbnail, CustomerPrices customerPrices) =>
        CalculateProductPrice(productThumbnail.Price, productThumbnail.OldPrice, productThumbnail.SpecialPrice, productThumbnail.SpecialPriceStart, productThumbnail.SpecialPriceEnd, customerPrices[productThumbnail.Id]);

    public CalculatedProductPrice CalculateProductPrice(Product product, CustomerPrices customerPrices) =>
        CalculateProductPrice(product.Price, product.OldPrice, product.SpecialPrice, product.SpecialPriceStart, product.SpecialPriceEnd, customerPrices[product.Id]);

    public CalculatedProductPrice CalculateProductPrice(decimal price, decimal? oldPrice, decimal? specialPrice, DateTimeOffset? specialPriceStart, DateTimeOffset? specialPriceEnd, decimal? customerPrice)
    {
        var percentOfSaving = 0;
        var calculatedPrice = price;

        if (specialPrice.HasValue && specialPriceStart < DateTimeOffset.UtcNow && DateTimeOffset.UtcNow < specialPriceEnd)
        {
            calculatedPrice = specialPrice.Value;
            RaiseOldPrice();
        }

        // A list price never makes a product dearer: the customer pays the lowest price they can get.
        if (customerPrice < calculatedPrice)
        {
            calculatedPrice = customerPrice.Value;
            RaiseOldPrice();
        }

        if (oldPrice.HasValue && oldPrice.Value > 0 && oldPrice > calculatedPrice)
        {
            percentOfSaving = (int)(100 - Math.Ceiling((calculatedPrice / oldPrice.Value) * 100));
        }

        return new CalculatedProductPrice(_currencyService)
        {
            Price = calculatedPrice,
            OldPrice = oldPrice,
            PercentOfSaving = percentOfSaving
        };

        void RaiseOldPrice()
        {
            if (!oldPrice.HasValue || oldPrice < price)
            {
                oldPrice = price;
            }
        }
    }
}
