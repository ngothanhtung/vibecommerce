using VibeCommerce.Module.Catalog.Models;

namespace VibeCommerce.Module.Pricing.Models;

/// <summary>"Buy X get Y": a product given away (or sold cheaper); a parent product covers its variants.</summary>
public class CartRuleGetProduct
{
    public long CartRuleId { get; set; }

    public CartRule CartRule { get; set; }

    public long ProductId { get; set; }

    public Product Product { get; set; }
}
