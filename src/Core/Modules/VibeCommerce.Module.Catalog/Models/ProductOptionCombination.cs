using System.ComponentModel.DataAnnotations;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Infrastructure.Models;

namespace VibeCommerce.Module.Catalog.Models;

[StorefrontTag("products")]
[StorefrontTag("product", Key = nameof(ProductId))]
public class ProductOptionCombination : EntityBase
{
    public long ProductId { get; set; }

    public Product Product { get; set; }

    public long OptionId { get; set; }

    public ProductOption Option { get; set; }

    [StringLength(450)]
    public string Value { get; set; }

    public int SortIndex { get; set; }
}
