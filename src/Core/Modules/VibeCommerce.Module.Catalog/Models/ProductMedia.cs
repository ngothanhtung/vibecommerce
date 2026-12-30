using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Infrastructure.Models;
using VibeCommerce.Module.Core.Models;

namespace VibeCommerce.Module.Catalog.Models;

[StorefrontTag("products")]
[StorefrontTag("product", Key = nameof(ProductId))]
public class ProductMedia : EntityBase
{
    public long ProductId { get; set; }

    public Product Product { get; set; }

    public long MediaId { get; set; }

    public Media Media { get; set; }

    public int DisplayOrder { get; set; }
}
