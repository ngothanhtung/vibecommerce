using System.Collections.Generic;

namespace VibeCommerce.Module.Orders.BackOffice.ViewModels;

/// <summary>The lines an order should have. A line left out is removed.</summary>
public class OrderLinesForm
{
    /// <summary>As given by the editor: refuses to save over a change made meanwhile.</summary>
    public string Version { get; set; }

    public IList<OrderLineForm> Lines { get; set; } = [];

    /// <summary>Discount on the whole order, besides those of the lines; null = suggested.</summary>
    public decimal? OrderDiscount { get; set; }

    /// <summary>Null = unchanged.</summary>
    public decimal? ShippingFee { get; set; }

    /// <summary>Why, for the order's history.</summary>
    public string Note { get; set; }
}

public class OrderLineForm
{
    /// <summary>Line of the order; null for a product being added.</summary>
    public long? Id { get; set; }

    public long ProductId { get; set; }

    public int Quantity { get; set; }
}

/// <param name="Problem">Why the lines can no longer be changed; null = they can.</param>
public record OrderLinesEditor(string Problem, string Version, IList<OrderLineView> Lines, OrderLinesTotals Totals);

/// <param name="Id">Null for a product being added.</param>
/// <param name="UnitPrice">What one unit costs the customer before tax and discounts.</param>
/// <param name="Total">The line with its discount and tax.</param>
/// <param name="IsLocked">Gift cards: issued with the order, so their lines stay as they are.</param>
/// <param name="Available">Units that can still be taken from stock besides those held for the order; null = not tracked.</param>
public record OrderLineView(long? Id, long ProductId, string Name, string Variation, string Sku, string ImageUrl, decimal UnitPrice, int Quantity, int OldQuantity,
    decimal DiscountAmount, decimal TaxAmount, decimal Total, bool IsLocked, int? Available);

/// <param name="Paid">Received for the order, less what was given back.</param>
public record OrderLinesTotals(decimal SubTotal, decimal LineDiscount, decimal OrderDiscount, decimal MaxOrderDiscount, decimal TaxAmount, decimal ShippingFee,
    decimal OtherFees, decimal RewardPointsAmount, decimal GiftCardAmount, decimal Total, decimal OldTotal, decimal Paid);
