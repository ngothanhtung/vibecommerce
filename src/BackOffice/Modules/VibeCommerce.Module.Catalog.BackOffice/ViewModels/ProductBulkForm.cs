using System.Collections.Generic;

namespace VibeCommerce.Module.Catalog.BackOffice.ViewModels;

/// <summary>The same change on several products (rows picked in the list); null = leave alone.</summary>
public class ProductBulkForm
{
    public IList<long> Ids { get; set; } = [];

    public bool? IsPublished { get; set; }

    public long? AddCategoryId { get; set; }

    public long? RemoveCategoryId { get; set; }

    public long? BrandId { get; set; }
}

/// <param name="Changed">Products that were not already like that.</param>
public record ProductBulkResult(int Changed);
