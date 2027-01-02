using System.Collections.Generic;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Infrastructure.Web.SmartTable;
using VibeCommerce.Module.Inventory.BackOffice.Services;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.BackOffice.Security;

namespace VibeCommerce.Module.Inventory.BackOfficeApi.Controllers;

[Area("Inventory")]
[RequirePermission(Permissions.InventoryView)]
[Route("api/warehouses")]
public class WarehouseProductApiController(IInventoryAdminService inventoryService) : Controller
{
    private readonly IInventoryAdminService _inventoryService = inventoryService;

    /// <summary>A page of products, telling which ones the warehouse holds.</summary>
    [RequirePermission(Permissions.InventoryManage)]
    [HttpPost("{warehouseId}/products")]
    [ProducesResponseType<SmartTableResult<BackOffice.ViewModels.MangeWarehouseProductItemVm>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> GetProducts(long warehouseId, [FromBody] SmartTableParam param) =>
        this.ToActionResult(await _inventoryService.GetWarehouseProducts(warehouseId, param), products => Ok(products));

    /// <summary>Starts keeping products in a warehouse.</summary>
    [RequirePermission(Permissions.InventoryManage)]
    [HttpPost("{warehouseId}/add-products")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> AddProducts(long warehouseId, [FromBody] IList<long> productIds) =>
        this.ToActionResult(await _inventoryService.AddProducts(warehouseId, productIds), Accepted);

    /// <summary>Starts keeping every product in a warehouse.</summary>
    [RequirePermission(Permissions.InventoryManage)]
    [HttpPost("{warehouseId}/add-all-products")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> AddAllProducts(long warehouseId) =>
        this.ToActionResult(await _inventoryService.AddAllProducts(warehouseId), Accepted);
}
