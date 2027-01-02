using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Module.Cms.BackOffice.Services;
using VibeCommerce.Module.Cms.BackOffice.ViewModels;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.BackOffice.Security;

namespace VibeCommerce.Module.Cms.BackOfficeApi.Controllers;

/// <summary>Storefront categories of CMS pages (tree, slug at /{slug}).</summary>
[Area("Cms")]
[Authorize]
[Route("api/page-categories")]
public class PageCategoryApiController(IPageCategoryAdminService service) : Controller
{
    private readonly IPageCategoryAdminService _service = service;

    /// <summary>Lists page categories.</summary>
    [HttpGet]
    [ProducesResponseType<System.Collections.Generic.IList<PageCategoryListItem>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get() => Json(await _service.GetCategories());

    /// <summary>Gets a page category.</summary>
    [HttpGet("{id}")]
    [ProducesResponseType<PageCategoryForm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(long id) => await _service.GetCategory(id) is { } model ? Json(model) : NotFound();

    /// <summary>Creates a page category.</summary>
    [RequirePermission(Permissions.PagesManage)]
    [HttpPost]
    [ProducesResponseType<CreatedId>(StatusCodes.Status201Created)]
    public async Task<IActionResult> Post([FromBody] PageCategoryForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return this.ToActionResult(await _service.CreateCategory(model), id => CreatedAtAction(nameof(Get), new { id }, new { id }));
    }

    /// <summary>Updates a page category.</summary>
    [RequirePermission(Permissions.PagesManage)]
    [HttpPut("{id}")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> Put(long id, [FromBody] PageCategoryForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return this.ToActionResult(await _service.UpdateCategory(id, model), Accepted);
    }

    /// <summary>Deletes a page category.</summary>
    [RequirePermission(Permissions.PagesManage)]
    [HttpDelete("{id}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Delete(long id) => this.ToActionResult(await _service.DeleteCategory(id), NoContent);
}
