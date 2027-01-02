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

/// <summary>Back-office groups of CMS pages (the storefront ignores them).</summary>
[Area("Cms")]
[Authorize]
[Route("api/page-groups")]
public class PageGroupApiController(IPageCategoryAdminService service) : Controller
{
    private readonly IPageCategoryAdminService _service = service;

    /// <summary>Lists page groups.</summary>
    [HttpGet]
    [ProducesResponseType<System.Collections.Generic.IList<PageGroupListItem>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get() => Json(await _service.GetGroups());

    /// <summary>Gets a page group.</summary>
    [HttpGet("{id}")]
    [ProducesResponseType<PageGroupForm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(long id) => await _service.GetGroup(id) is { } model ? Json(model) : NotFound();

    /// <summary>Creates a page group.</summary>
    [RequirePermission(Permissions.PagesManage)]
    [HttpPost]
    [ProducesResponseType<CreatedId>(StatusCodes.Status201Created)]
    public async Task<IActionResult> Post([FromBody] PageGroupForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        var id = await _service.CreateGroup(model);
        return CreatedAtAction(nameof(Get), new { id }, new { id });
    }

    /// <summary>Updates a page group.</summary>
    [RequirePermission(Permissions.PagesManage)]
    [HttpPut("{id}")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> Put(long id, [FromBody] PageGroupForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return this.ToActionResult(await _service.UpdateGroup(id, model), Accepted);
    }

    /// <summary>Deletes a page group.</summary>
    [RequirePermission(Permissions.PagesManage)]
    [HttpDelete("{id}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Delete(long id) => this.ToActionResult(await _service.DeleteGroup(id), NoContent);
}
