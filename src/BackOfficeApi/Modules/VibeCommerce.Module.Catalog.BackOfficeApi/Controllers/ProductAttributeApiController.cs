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
[Route("api/product-attributes")]
public class ProductAttributeApiController(IProductAttributeAdminService attributeService) : Controller
{
    private readonly IProductAttributeAdminService _attributeService = attributeService;

    /// <summary>Lists product attributes.</summary>
    [HttpGet]
    [ProducesResponseType<IList<ProductAttributeListItem>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> List() => Json(await _attributeService.GetAttributes());

    /// <summary>Gets a product attribute.</summary>
    [HttpGet("{id}")]
    [ProducesResponseType<ProductAttributeFormVm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(long id) => await _attributeService.GetAttribute(id) is { } model ? Json(model) : NotFound();

    /// <summary>Creates a product attribute.</summary>
    [RequirePermission(Permissions.AttributesManage)]
    [HttpPost]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public async Task<IActionResult> Post([FromBody] ProductAttributeFormVm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        await _attributeService.CreateAttribute(model);
        return Ok();
    }

    /// <summary>Updates a product attribute.</summary>
    [RequirePermission(Permissions.AttributesManage)]
    [HttpPut("{id}")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public async Task<IActionResult> Put(long id, [FromBody] ProductAttributeFormVm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return this.ToActionResult(await _attributeService.UpdateAttribute(id, model), Ok);
    }

    /// <summary>Deletes a product attribute.</summary>
    [RequirePermission(Permissions.AttributesManage)]
    [HttpDelete("{id}")]
    [ProducesResponseType<bool>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Delete(long id) => this.ToActionResult(await _attributeService.DeleteAttribute(id), () => Json(true));
}
