using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Infrastructure.Web.SmartTable;
using VibeCommerce.Module.Core.BackOffice.Security;
using VibeCommerce.Module.Inventory.BackOffice.Services;
using VibeCommerce.Module.Inventory.BackOffice.ViewModels;

namespace VibeCommerce.Module.Inventory.BackOfficeApi.Controllers;

[Area("Inventory")]
[RequirePermission(Permissions.InventoryView)]
[Route("api/suppliers")]
public class SupplierApiController(IInventorySetupAdminService setup) : Controller
{
    private readonly IInventorySetupAdminService _setup = setup;

    /// <summary>Active suppliers, for pickers.</summary>
    [HttpGet]
    [ProducesResponseType<System.Collections.Generic.IList<SupplierOption>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Options() => Ok(await _setup.GetSupplierOptions());

    /// <summary>A page of suppliers, filtered and sorted.</summary>
    [HttpPost("grid")]
    [ProducesResponseType<SmartTableResult<SupplierListItem>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Grid([FromBody] SmartTableParam param) => Ok(await _setup.GetSupplierGrid(param));

    /// <summary>Gets a supplier.</summary>
    [HttpGet("{id:long}")]
    [ProducesResponseType<SupplierForm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(long id) => this.ToActionResult(await _setup.GetSupplier(id), supplier => Ok(supplier));

    /// <summary>Creates a supplier.</summary>
    [RequirePermission(Permissions.InventoryManage)]
    [HttpPost]
    [ProducesResponseType<CreatedId>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Post([FromBody] SupplierForm form) => this.ToActionResult(await _setup.CreateSupplier(form), id => Ok(new { id }));

    /// <summary>Updates a supplier.</summary>
    [RequirePermission(Permissions.InventoryManage)]
    [HttpPut("{id:long}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Put(long id, [FromBody] SupplierForm form) => this.ToActionResult(await _setup.UpdateSupplier(id, form), NoContent);

    /// <summary>Deletes a supplier.</summary>
    [RequirePermission(Permissions.InventoryManage)]
    [HttpDelete("{id:long}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Delete(long id) => this.ToActionResult(await _setup.DeleteSupplier(id), NoContent);
}

/// <summary>Components of a combo product (automatic deduction of the components when the combo is sold).</summary>
[Area("Inventory")]
[Route("api/products/{productId:long}/components")]
public class ProductComponentApiController(IInventorySetupAdminService setup) : Controller
{
    private readonly IInventorySetupAdminService _setup = setup;

    /// <summary>Gets the components of a combo.</summary>
    [RequirePermission(Permissions.InventoryView, Permissions.ProductsManage)]
    [HttpGet]
    [ProducesResponseType<ProductComponentsVm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(long productId) => this.ToActionResult(await _setup.GetComponents(productId), components => Ok(components));

    /// <summary>Saves the components of a combo; an empty list makes it an ordinary product again.</summary>
    [RequirePermission(Permissions.InventoryManage, Permissions.ProductsManage)]
    [HttpPut]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Put(long productId, [FromBody] ProductComponentsForm form) => this.ToActionResult(await _setup.SaveComponents(productId, form), NoContent);
}

/// <summary>Inventory monitor (reconciliation, low stock) and settings.</summary>
[Area("Inventory")]
[RequirePermission(Permissions.InventoryView)]
[Route("api/inventory")]
public class InventoryMonitorApiController(IInventorySetupAdminService setup) : Controller
{
    private readonly IInventorySetupAdminService _setup = setup;

    public class AvailabilityFix
    {
        public int FixedCount { get; set; }
    }

    /// <summary>Checks the stock for drifted quantities, mismatched holds and negative stock.</summary>
    [HttpGet("monitor")]
    [ProducesResponseType<InventoryMonitorVm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Monitor() => Ok(await _setup.GetMonitor());

    /// <summary>Recomputes the sellable quantities that do not match the warehouses.</summary>
    [RequirePermission(Permissions.InventoryApprove)]
    [HttpPost("monitor/fix-availability")]
    [ProducesResponseType<AvailabilityFix>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Fix() => Ok(new AvailabilityFix { FixedCount = await _setup.FixAvailability() });

    /// <summary>Gets the inventory settings.</summary>
    [HttpGet("settings")]
    [ProducesResponseType<InventorySettingsForm>(StatusCodes.Status200OK)]
    public IActionResult Settings() => Ok(_setup.GetSettings());

    /// <summary>Saves the inventory settings.</summary>
    [RequirePermission(Permissions.InventoryApprove)]
    [HttpPut("settings")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> SaveSettings([FromBody] InventorySettingsForm form) => this.ToActionResult(await _setup.SaveSettings(form), NoContent);
}
