using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Infrastructure.Models;

namespace VibeCommerce.Module.Catalog.Models;

[StorefrontTag("products")]
[StorefrontTag("product", Key = nameof(ProductId))]
public class ProductAttributeValue : EntityBase
{
    public long AttributeId { get; set; }

    public ProductAttribute Attribute { get; set; }

    public long ProductId { get; set; }

    public Product Product { get; set; }

    public string Value { get; set; }
}
