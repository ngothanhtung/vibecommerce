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

[Area("Cms")]
[Authorize]
[Route("api/pages")]
public class PageApiController(IPageAdminService pageService) : Controller
{
    private readonly IPageAdminService _pageService = pageService;

    /// <summary>Lists CMS pages.</summary>
    [HttpGet]
    [ProducesResponseType<System.Collections.Generic.IList<PageListItem>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get() => Json(await _pageService.GetPages());

    /// <summary>Gets a CMS page.</summary>
    [HttpGet("{id}")]
    [ProducesResponseType<PageForm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(long id) => await _pageService.Get(id) is { } model ? Json(model) : NotFound();

    /// <summary>Creates a CMS page.</summary>
    [RequirePermission(Permissions.PagesManage)]
    [HttpPost]
    [ProducesResponseType<CreatedId>(StatusCodes.Status201Created)]
    public async Task<IActionResult> Post([FromBody] PageForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return this.ToActionResult(await _pageService.Create(model), id => CreatedAtAction(nameof(Get), new { id }, new { id }));
    }

    /// <summary>Updates a CMS page.</summary>
    [RequirePermission(Permissions.PagesManage)]
    [HttpPut("{id}")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> Put(long id, [FromBody] PageForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return this.ToActionResult(await _pageService.Update(id, model), Accepted);
    }

    /// <summary>Deletes a CMS page.</summary>
    [RequirePermission(Permissions.PagesManage)]
    [HttpDelete("{id}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Delete(long id) => this.ToActionResult(await _pageService.Delete(id), NoContent);
}
