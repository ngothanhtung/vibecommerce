namespace VibeCommerce.Module.Catalog.BackOffice.ViewModels;

public class ProductPriceItemForm
{
    public long Id { get; set; }

    /// <summary>Empty = the price stays as it is.</summary>
    public decimal? NewPrice { get; set; }

    public decimal? NewOldPrice { get; set; }

    /// <summary>Removes the compare-at price (an empty <see cref="NewOldPrice"/> leaves it alone).</summary>
    public bool ClearOldPrice { get; set; }
}
