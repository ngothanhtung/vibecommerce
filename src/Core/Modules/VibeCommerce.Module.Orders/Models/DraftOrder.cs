using System;
using System.ComponentModel.DataAnnotations;
using VibeCommerce.Infrastructure.Models;
using VibeCommerce.Module.Core.Models;

namespace VibeCommerce.Module.Orders.Models;

/// <summary>
/// An order staff are still putting together ("create order" saved for later): what was typed in, not prices or stock.
/// Nothing is held until it becomes an order (<see cref="OrderId"/>).
/// </summary>
public class DraftOrder : EntityBase
{
    public long? CustomerId { get; set; }

    public User Customer { get; set; }

    /// <summary>The form as JSON (products and quantities, coupon, address, shipping method).</summary>
    [Required]
    public string Data { get; set; }

    public int ItemCount { get; set; }

    /// <summary>The goods at the prices and discounts of the last save, without shipping.</summary>
    public decimal EstimatedTotal { get; set; }

    [StringLength(1000)]
    public string Note { get; set; }

    public DateTimeOffset CreatedOn { get; set; } = DateTimeOffset.UtcNow;

    public long CreatedById { get; set; }

    public User CreatedBy { get; set; }

    public DateTimeOffset LatestUpdatedOn { get; set; } = DateTimeOffset.UtcNow;

    /// <summary>Set once it became an order; the draft is then read only.</summary>
    public DateTimeOffset? CompletedOn { get; set; }

    public long? OrderId { get; set; }

    public Order Order { get; set; }
}
