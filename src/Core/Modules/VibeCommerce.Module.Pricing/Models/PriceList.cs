using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Infrastructure.Models;
using VibeCommerce.Module.Core.Models;

namespace VibeCommerce.Module.Pricing.Models;

/// <summary>
/// Prices of chosen products for some customer groups (wholesale, VIP…) or for everyone (a sale), optionally for a
/// limited time. A customer who is on several lists pays the lowest price, never more than the public one.
/// </summary>
[StorefrontTag("prices")]
public class PriceList : EntityBase
{
    [Required(ErrorMessage = "The {0} field is required.")]
    [StringLength(450)]
    public string Name { get; set; }

    /// <summary>Staff note, never shown to shoppers.</summary>
    [StringLength(1000)]
    public string Description { get; set; }

    public bool IsActive { get; set; }

    public DateTimeOffset? StartOn { get; set; }

    public DateTimeOffset? EndOn { get; set; }

    /// <summary>Everyone gets the prices, guests too; otherwise only members of <see cref="CustomerGroups"/>.</summary>
    public bool IsForEveryone { get; set; }

    public DateTimeOffset CreatedOn { get; set; } = DateTimeOffset.UtcNow;

    public DateTimeOffset LatestUpdatedOn { get; set; } = DateTimeOffset.UtcNow;

    public IList<PriceListCustomerGroup> CustomerGroups { get; set; } = [];

    public IList<PriceListItem> Items { get; set; } = [];
}

public class PriceListCustomerGroup
{
    public long PriceListId { get; set; }

    public PriceList PriceList { get; set; }

    public long CustomerGroupId { get; set; }

    public CustomerGroup CustomerGroup { get; set; }
}
