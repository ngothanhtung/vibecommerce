using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;

namespace VibeCommerce.Module.Pricing.BackOffice.ViewModels;

/// <summary>A price list in the list page.</summary>
public record PriceListRow(
    long Id,
    string Name,
    bool IsActive,
    DateTimeOffset? StartOn,
    DateTimeOffset? EndOn,
    bool IsForEveryone,
    IReadOnlyList<string> CustomerGroups,
    int ItemCount);

/// <summary>The price of one product (or variant) on a list.</summary>
public record PriceListItemForm(long ProductId, decimal Price);

public class PriceListForm
{
    public long Id { get; set; }

    [Required(ErrorMessage = "The {0} field is required.")]
    [StringLength(450)]
    public string Name { get; set; }

    /// <summary>Staff note, never shown to shoppers.</summary>
    [StringLength(1000)]
    public string Description { get; set; }

    public bool IsActive { get; set; } = true;

    public DateTimeOffset? StartOn { get; set; }

    public DateTimeOffset? EndOn { get; set; }

    /// <summary>Everyone gets the prices; otherwise only the customers of <see cref="CustomerGroupIds"/>.</summary>
    public bool IsForEveryone { get; set; }

    public IList<long> CustomerGroupIds { get; set; } = [];

    /// <summary>Replaces the prices of the list. The price of a product with variants counts for its variants without one of their own.</summary>
    public IList<PriceListItemForm> Items { get; set; } = [];
}

public record PriceListVariant(long Id, string Name, string Sku, decimal Price, decimal SellingPrice);

/// <summary>A product to price: its regular price, what everyone pays now (special price, no price list) and its variants.</summary>
public record PriceListProduct(
    long Id,
    string Name,
    string Sku,
    bool IsPublished,
    string ThumbnailImageUrl,
    decimal Price,
    decimal SellingPrice,
    IReadOnlyList<PriceListVariant> Variants);

public record PriceListDetail(PriceListForm Form, IReadOnlyList<PriceListProduct> Products);

/// <summary>A price list with a price of the product or of one of its variants.</summary>
public record ProductPriceListRow(
    long Id,
    string Name,
    bool IsActive,
    DateTimeOffset? StartOn,
    DateTimeOffset? EndOn,
    bool IsForEveryone,
    IReadOnlyList<string> CustomerGroups,
    decimal MinPrice,
    decimal MaxPrice);
