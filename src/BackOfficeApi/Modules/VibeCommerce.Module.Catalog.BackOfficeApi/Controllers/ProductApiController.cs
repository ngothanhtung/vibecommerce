using System;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Infrastructure.Web.SmartTable;
using VibeCommerce.Module.Catalog.BackOffice.Services;
using VibeCommerce.Module.Catalog.BackOffice.ViewModels;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.BackOffice.Security;

namespace VibeCommerce.Module.Catalog.BackOfficeApi.Controllers;

/// <summary>Products of the back office (see <see cref="IProductAdminService"/>); forms are multipart (images, documents).</summary>
[Area("Catalog")]
[Authorize]
[Route("api/products")]
public class ProductApiController(IProductAdminService productService) : Controller
{
    private readonly IProductAdminService _productService = productService;

    /// <summary>The first products that can be sold and whose name contains the text, for pickers (parents with variants excluded).</summary>
    [HttpGet("quick-search")]
    [ProducesResponseType<System.Collections.Generic.IList<Core.BackOffice.ViewModels.Option<long>>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> QuickSearch(string name) => Ok(await _productService.QuickSearch(name));

    /// <summary>Gets a product with its options, variants and links.</summary>
    [HttpGet("{id}")]
    [ProducesResponseType<ProductVm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(long id) => this.ToActionResult(await _productService.Get(id), product => Json(product));

    /// <summary>A page of products, filtered and sorted.</summary>
    [HttpPost("grid")]
    [ProducesResponseType<SmartTableResult<ProductListItem>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> List([FromBody] SmartTableParam param) => Json(await _productService.GetGrid(param));

    /// <summary>Creates a product (multipart form: the product and its files).</summary>
    [RequirePermission(Permissions.ProductsManage)]
    [HttpPost]
    [ProducesResponseType<CreatedId>(StatusCodes.Status201Created)]
    public async Task<IActionResult> Post([FromForm] ProductForm model)
    {
        BindUploadedFiles(model);
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return this.ToActionResult(await _productService.Create(model), id => CreatedAtAction(nameof(Get), new { id }, new { id }));
    }

    /// <summary>Updates a product (multipart form). Options, variants and links missing from the form are removed.</summary>
    [RequirePermission(Permissions.ProductsManage)]
    [HttpPut("{id}")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> Put(long id, [FromForm] ProductForm model)
    {
        BindUploadedFiles(model);
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return this.ToActionResult(await _productService.Update(id, model), Accepted);
    }

    /// <summary>Publishes a product, or hides it when it is published.</summary>
    [RequirePermission(Permissions.ProductsManage)]
    [HttpPost("change-status/{id}")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> ChangeStatus(long id) => this.ToActionResult(await _productService.TogglePublished(id), Accepted);

    /// <summary>Deletes a product.</summary>
    [RequirePermission(Permissions.ProductsManage)]
    [HttpDelete("{id}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Delete(long id) => this.ToActionResult(await _productService.Delete(id), NoContent);

    /// <summary>The model binder cannot map the file collections (productImages[0], product[variations][1][newImages]…).</summary>
    private void BindUploadedFiles(ProductForm model)
    {
        foreach (var file in Request.Form.Files)
        {
            if (file.Name.Contains("productImages"))
            {
                model.ProductImages.Add(file);
            }
            else if (file.Name.Contains("productDocuments"))
            {
                model.ProductDocuments.Add(file);
            }
            else if (file.Name.Contains("product[variations]"))
            {
                var key = file.Name.Replace("product", "");
                var keyParts = key.Split(['[', ']'], StringSplitOptions.RemoveEmptyEntries);
                var variantIndex = int.Parse(keyParts[1]);
                if (key.Contains("newImages"))
                {
                    model.Product.Variations[variantIndex].NewImages.Add(file);
                }
                else
                {
                    model.Product.Variations[variantIndex].ThumbnailImage = file;
                }
            }
        }
    }
}
