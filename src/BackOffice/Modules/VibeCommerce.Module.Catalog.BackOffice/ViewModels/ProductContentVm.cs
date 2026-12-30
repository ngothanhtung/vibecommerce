namespace VibeCommerce.Module.Catalog.BackOffice.ViewModels;

/// <summary>The product's texts in one language other than the store's default; an empty text shows the original.</summary>
public class ProductContentVm
{
    public string Culture { get; set; }

    public string Name { get; set; }

    public string ShortDescription { get; set; }

    public string Description { get; set; }

    public string Specification { get; set; }
}
