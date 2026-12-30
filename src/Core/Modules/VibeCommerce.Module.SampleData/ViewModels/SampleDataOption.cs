using System.Collections.Generic;

namespace VibeCommerce.Module.SampleData.ViewModels;

public class SampleDataOption
{
    public string Industry { get; set; }

    /// <summary>Currency the store changes to with the load, with that currency's decimals; empty = the store's own.</summary>
    public string CurrencyCode { get; set; }

    public IList<string> AvailableIndustries { get; set; } = [];
}
