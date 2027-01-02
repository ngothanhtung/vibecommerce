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
[Route("api/product-attribute-groups")]
public class ProductAttributeGroupApiController(IProductAttributeAdminService attributeService) : Controller
{
    private readonly IProductAttributeAdminService _attributeService = attributeService;

    /// <summary>Lists product attribute groups.</summary>
    [HttpGet]
    [ProducesResponseType<IList<ProductAttributeGroupFormVm>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get() => Json(await _attributeService.GetGroups());

    /// <summary>Gets a product attribute group.</summary>
    [HttpGet("{id}")]
    [ProducesResponseType<ProductAttributeGroupFormVm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(long id) => await _attributeService.GetGroup(id) is { } model ? Json(model) : NotFound();

    /// <summary>Creates a product attribute group.</summary>
    [RequirePermission(Permissions.AttributesManage)]
    [HttpPost]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public async Task<IActionResult> Post([FromBody] ProductAttributeGroupFormVm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        await _attributeService.CreateGroup(model);
        return Ok();
    }

    /// <summary>Updates a product attribute group.</summary>
    [RequirePermission(Permissions.AttributesManage)]
    [HttpPut("{id}")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public async Task<IActionResult> Put(long id, [FromBody] ProductAttributeGroupFormVm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return this.ToActionResult(await _attributeService.UpdateGroup(id, model), Ok);
    }

    /// <summary>Deletes a product attribute group.</summary>
    [RequirePermission(Permissions.AttributesManage)]
    [HttpDelete("{id}")]
    [ProducesResponseType<bool>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Delete(long id) => this.ToActionResult(await _attributeService.DeleteGroup(id), () => Json(true));
}
