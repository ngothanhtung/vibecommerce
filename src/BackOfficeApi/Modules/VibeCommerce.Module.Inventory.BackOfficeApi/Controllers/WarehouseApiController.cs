using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Infrastructure.Web.SmartTable;
using VibeCommerce.Module.Inventory.BackOffice.Services;
using VibeCommerce.Module.Inventory.BackOffice.ViewModels;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.BackOffice.Security;

namespace VibeCommerce.Module.Inventory.BackOfficeApi.Controllers;

[Area("Inventory")]
[Authorize]
[Route("api/warehouses")]
public class WarehouseApiController(IInventoryAdminService inventoryService) : Controller
{
    private readonly IInventoryAdminService _inventoryService = inventoryService;

    /// <summary>Lists warehouses.</summary>
    [HttpGet]
    [ProducesResponseType<System.Collections.Generic.IList<WarehouseOption>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get() => Ok(await _inventoryService.GetWarehouses());

    /// <summary>A page of warehouses, filtered and sorted.</summary>
    [HttpPost("grid")]
    [ProducesResponseType<SmartTableResult<WarehouseListItem>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> List([FromBody] SmartTableParam param) => Json(await _inventoryService.GetWarehouseGrid(param));

    /// <summary>Gets a warehouse.</summary>
    [HttpGet("{id}")]
    [ProducesResponseType<WarehouseVm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(long id) => this.ToActionResult(await _inventoryService.GetWarehouse(id), model => Json(model));

    /// <summary>Creates a warehouse.</summary>
    [RequirePermission(Permissions.InventoryManage)]
    [HttpPost]
    [ProducesResponseType(StatusCodes.Status201Created)]
    public async Task<IActionResult> Post([FromBody] WarehouseVm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return this.ToActionResult(await _inventoryService.CreateWarehouse(model), id => CreatedAtAction(nameof(Get), new { id }, null));
    }

    /// <summary>Updates a warehouse.</summary>
    [RequirePermission(Permissions.InventoryManage)]
    [HttpPut("{id}")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> Put(long id, [FromBody] WarehouseVm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return this.ToActionResult(await _inventoryService.UpdateWarehouse(id, model), Accepted);
    }

    /// <summary>Deletes a warehouse.</summary>
    [RequirePermission(Permissions.InventoryManage)]
    [HttpDelete("{id}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Delete(long id) => this.ToActionResult(await _inventoryService.DeleteWarehouse(id), NoContent);
}
