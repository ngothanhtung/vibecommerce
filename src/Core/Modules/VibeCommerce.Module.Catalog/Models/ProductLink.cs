using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Infrastructure.Models;

namespace VibeCommerce.Module.Catalog.Models;

[StorefrontTag("products")]
[StorefrontTag("product", Key = nameof(ProductId))]
public class ProductLink : EntityBase
{
    public long ProductId { get; set; }

    public Product Product { get; set; }

    public long LinkedProductId { get; set; }

    public Product LinkedProduct { get; set; }

    public ProductLinkType LinkType { get; set; }
}
