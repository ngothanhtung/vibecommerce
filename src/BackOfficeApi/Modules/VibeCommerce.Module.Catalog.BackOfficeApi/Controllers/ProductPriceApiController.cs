using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Helpers;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Infrastructure.Web.SmartTable;
using VibeCommerce.Module.Catalog.BackOffice.Services;
using VibeCommerce.Module.Catalog.BackOffice.ViewModels;
using VibeCommerce.Module.Catalog.Models;
using VibeCommerce.Module.Catalog.ViewModels;
using VibeCommerce.Module.Core.BackOffice.Services;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.BackOffice.Security;

namespace VibeCommerce.Module.Catalog.BackOfficeApi.Controllers;

[Area("Catalog")]
[Authorize]
[Route("api/product-prices")]
public class ProductPriceApiController(IProductPriceAdminService priceService) : Controller
{
    private readonly IProductPriceAdminService _priceService = priceService;

    /// <summary>A page of products with their prices, filtered and sorted.</summary>
    [HttpPost("grid")]
    [ProducesResponseType<SmartTableResult<ProductPriceListItem>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> List([FromBody] SmartTableParam param) => Ok(await _priceService.GetGrid(param));

    /// <summary>Saves the prices of several products at once.</summary>
    [RequirePermission(Permissions.ProductsManage)]
    [HttpPut]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> Put([FromBody] IList<ProductPriceItemForm> productPriceItemForms) =>
        this.ToActionResult(await _priceService.Update(productPriceItemForms ?? []), Accepted);
}
