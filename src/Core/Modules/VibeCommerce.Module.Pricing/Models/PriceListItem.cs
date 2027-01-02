using VibeCommerce.Infrastructure.Models;
using VibeCommerce.Module.Catalog.Models;

namespace VibeCommerce.Module.Pricing.Models;

/// <summary>The price of one product on a list. The price of a product with variants counts for each variant without one of its own.</summary>
public class PriceListItem : EntityBase
{
    public long PriceListId { get; set; }

    public PriceList PriceList { get; set; }

    public long ProductId { get; set; }

    public Product Product { get; set; }

    public decimal Price { get; set; }
}
