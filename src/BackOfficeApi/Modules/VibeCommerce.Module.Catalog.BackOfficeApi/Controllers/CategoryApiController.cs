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
[Route("api/categories")]
public class CategoryApiController(ICategoryAdminService categoryService) : Controller
{
    private readonly ICategoryAdminService _categoryService = categoryService;

    /// <summary>Lists categories.</summary>
    [HttpGet]
    [ProducesResponseType<IList<CategoryListItem>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get() => Json(await _categoryService.GetAll());

    /// <summary>Gets a category.</summary>
    [HttpGet("{id}")]
    [ProducesResponseType<CategoryForm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(long id) => await _categoryService.Get(id) is { } model ? Json(model) : NotFound();

    /// <summary>Creates a category.</summary>
    [RequirePermission(Permissions.CategoriesManage)]
    [HttpPost]
    [ProducesResponseType(StatusCodes.Status201Created)]
    public async Task<IActionResult> Post([FromForm] CategoryForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        var id = await _categoryService.Create(model);
        return CreatedAtAction(nameof(Get), new { id }, null);
    }

    /// <summary>Updates a category.</summary>
    [RequirePermission(Permissions.CategoriesManage)]
    [HttpPut("{id}")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> Put(long id, [FromForm] CategoryForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return this.ToActionResult(await _categoryService.Update(id, model), Accepted);
    }

    /// <summary>Deletes a category.</summary>
    [RequirePermission(Permissions.CategoriesManage)]
    [HttpDelete("{id}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Delete(long id) => this.ToActionResult(await _categoryService.Delete(id), NoContent);

    /// <summary>A page of the products in a category.</summary>
    [RequirePermission(Permissions.CategoriesManage)]
    [HttpPost("{id}/products")]
    [ProducesResponseType<SmartTableResult<CategoryProductItem>>(StatusCodes.Status200OK)]
    public IActionResult GetProducts(long id, [FromBody] SmartTableParam param) => Json(_categoryService.GetProducts(id, param));

    /// <summary>Changes how a product shows in its category (featured, display order).</summary>
    [RequirePermission(Permissions.CategoriesManage)]
    [HttpPut("update-product/{id}")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> UpdateProduct(long id, [FromBody] ProductCategoryForm model) =>
        this.ToActionResult(await _categoryService.UpdateProduct(id, model), Accepted);
}
