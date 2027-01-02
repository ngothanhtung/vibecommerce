using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Module.News.BackOffice.Services;
using VibeCommerce.Module.News.BackOffice.ViewModels;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.BackOffice.Security;

namespace VibeCommerce.Module.News.BackOfficeApi.Controllers;

[Area("News")]
[Authorize]
[Route("api/news-categories")]
public class NewsCategoryApiController(INewsAdminService newsService) : Controller
{
    private readonly INewsAdminService _newsService = newsService;

    /// <summary>Lists news categories.</summary>
    [HttpGet]
    [ProducesResponseType<System.Collections.Generic.IList<NewsCategoryListItem>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get() => Json(await _newsService.GetCategories());

    /// <summary>Gets a news category.</summary>
    [HttpGet("{id}")]
    [ProducesResponseType<NewsCategoryForm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(long id) => await _newsService.GetCategory(id) is { } model ? Json(model) : NotFound();

    /// <summary>Creates a news category.</summary>
    [RequirePermission(Permissions.NewsManage)]
    [HttpPost]
    [ProducesResponseType(StatusCodes.Status201Created)]
    public async Task<IActionResult> Post([FromBody] NewsCategoryForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        var id = await _newsService.CreateCategory(model);
        return CreatedAtAction(nameof(Get), new { id }, null);
    }

    /// <summary>Updates a news category.</summary>
    [RequirePermission(Permissions.NewsManage)]
    [HttpPut("{id}")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> Put(long id, [FromBody] NewsCategoryForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return this.ToActionResult(await _newsService.UpdateCategory(id, model), Accepted);
    }

    /// <summary>Deletes a news category.</summary>
    [RequirePermission(Permissions.NewsManage)]
    [HttpDelete("{id}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Delete(long id) => this.ToActionResult(await _newsService.DeleteCategory(id), NoContent);
}
