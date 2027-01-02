using System.Collections.Generic;

namespace VibeCommerce.Module.Orders.BackOffice.ViewModels;

/// <summary>Search object of the order grid and its CSV exports (filter chips and search box).</summary>
public class OrderGridFilter
{
    public long? Id { get; set; }

    /// <summary>Orders of one customer (customer detail).</summary>
    public long? CustomerId { get; set; }

    /// <summary>Only these orders (rows picked in the list).</summary>
    public List<long> Ids { get; set; } = [];

    /// <summary>One status (dashboard tabs).</summary>
    public int? Status { get; set; }

    /// <summary>Any of these statuses (filter chip).</summary>
    public List<int> Statuses { get; set; } = [];

    /// <summary>
    /// The search box: order number ("1023" or "#1023"), customer name or email, phone number, name of the person receiving
    /// the goods, or a tracking number.
    /// </summary>
    public string Search { get; set; }

    public string CustomerName { get; set; }

    /// <summary>Store-local day range: "today", "7d", "30d", "90d", "12m" or "yyyy-MM-dd..yyyy-MM-dd".</summary>
    public string Created { get; set; }

    /// <summary>Order total "min..max".</summary>
    public string Total { get; set; }

    public List<string> PaymentMethods { get; set; } = [];

    /// <summary>Sales channels: "pos" (cash registers) and/or "online".</summary>
    public List<string> Channels { get; set; } = [];
}
