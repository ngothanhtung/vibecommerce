using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using VibeCommerce.Module.Core.BackOffice.ViewModels;

namespace VibeCommerce.Module.Orders.BackOffice.ViewModels;

public class DraftOrderGridFilter
{
    /// <summary>Draft number, customer name, email or phone number, or note.</summary>
    public string Search { get; set; }

    /// <summary>"open" (default) or "done" (became an order).</summary>
    public string State { get; set; }
}

public record DraftOrderGridItem
{
    public long Id { get; init; }

    public string CustomerName { get; init; }

    public string CustomerPhone { get; init; }

    public int ItemCount { get; init; }

    public decimal EstimatedTotal { get; init; }

    public string Note { get; init; }

    public string CreatedBy { get; init; }

    public DateTimeOffset LatestUpdatedOn { get; init; }

    public long? OrderId { get; init; }
}

/// <summary>"Create order" as typed in so far; every part may be missing.</summary>
public class DraftOrderForm
{
    public long? CustomerId { get; set; }

    public IList<DraftOrderLine> Items { get; set; } = [];

    [StringLength(450)]
    public string CouponCode { get; set; }

    /// <summary>A saved address of the customer; null or 0 = <see cref="Address"/>.</summary>
    public long? AddressId { get; set; }

    public DraftOrderAddress Address { get; set; }

    [StringLength(450)]
    public string ShippingMethod { get; set; }

    [StringLength(1000)]
    public string OrderNote { get; set; }
}

public class DraftOrderLine
{
    public long ProductId { get; set; }

    public int Quantity { get; set; }
}

public class DraftOrderAddress
{
    public string ContactName { get; set; }

    public string Phone { get; set; }

    public string AddressLine1 { get; set; }

    public string CountryId { get; set; }

    public long? StateOrProvinceId { get; set; }

    public long? DistrictId { get; set; }

    public string City { get; set; }

    public string ZipCode { get; set; }
}

/// <param name="CanOrder">Still on sale; otherwise the line must be removed before ordering.</param>
public record DraftOrderProduct(long Id, string Name, string Sku, decimal Price, string ThumbnailImageUrl, bool CanOrder);

/// <param name="Customer">Null when none was picked, or the account was deleted since.</param>
/// <param name="OrderId">The order it became; the draft is then read only.</param>
public record DraftOrderDetail(long Id, DraftOrderForm Form, UserQuickSearchItem Customer, IList<DraftOrderProduct> Products, DateTimeOffset CreatedOn, string CreatedBy,
    DateTimeOffset? CompletedOn, long? OrderId);
