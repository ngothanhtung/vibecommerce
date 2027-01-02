using VibeCommerce.Module.Catalog.Models;

namespace VibeCommerce.Module.Pricing.Models;

/// <summary>"Buy X get Y": a category whose products are given away (or sold cheaper).</summary>
public class CartRuleGetCategory
{
    public long CartRuleId { get; set; }

    public CartRule CartRule { get; set; }

    public long CategoryId { get; set; }

    public Category Category { get; set; }
}
