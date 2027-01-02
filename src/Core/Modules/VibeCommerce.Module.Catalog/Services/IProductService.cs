using System.Collections.Generic;
using System.Threading.Tasks;
using VibeCommerce.Module.Catalog.Models;

namespace VibeCommerce.Module.Catalog.Services;

public interface IProductService
{
    Task Create(Product product);

    Task Update(Product product);

    Task Delete(Product product);

    /// <summary>Creates the new and updates the loaded products together: for imports, where saving one by one takes minutes.</summary>
    Task SaveAll(IReadOnlyList<Product> products);
}
