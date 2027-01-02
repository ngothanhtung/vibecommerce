using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Infrastructure.Web.SmartTable;
using VibeCommerce.Module.News.BackOffice.Services;
using VibeCommerce.Module.News.BackOffice.ViewModels;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.BackOffice.Security;

namespace VibeCommerce.Module.News.BackOfficeApi.Controllers;

[Area("News")]
[Authorize]
[Route("api/news-items")]
public class NewsItemApiController(INewsAdminService newsService) : Controller
{
    private readonly INewsAdminService _newsService = newsService;

    /// <summary>A page of news items, filtered and sorted.</summary>
    [HttpPost("grid")]
    [ProducesResponseType<SmartTableResult<NewsItemListItem>>(StatusCodes.Status200OK)]
    public IActionResult Get([FromBody] SmartTableParam param) => Json(_newsService.GetItemGrid(param));

    /// <summary>Gets a news item.</summary>
    [HttpGet("{id}")]
    [ProducesResponseType<NewsItemForm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(long id) => await _newsService.GetItem(id) is { } model ? Json(model) : NotFound();

    /// <summary>Creates a news item.</summary>
    [RequirePermission(Permissions.NewsManage)]
    [HttpPost]
    [ProducesResponseType(StatusCodes.Status201Created)]
    public async Task<IActionResult> Post([FromForm] NewsItemForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        var id = await _newsService.CreateItem(model);
        return CreatedAtAction(nameof(Get), new { id }, null);
    }

    /// <summary>Updates a news item.</summary>
    [RequirePermission(Permissions.NewsManage)]
    [HttpPut("{id}")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> Put(long id, [FromForm] NewsItemForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return this.ToActionResult(await _newsService.UpdateItem(id, model), Accepted);
    }

    /// <summary>Deletes a news item.</summary>
    [RequirePermission(Permissions.NewsManage)]
    [HttpDelete("{id}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Delete(long id) => this.ToActionResult(await _newsService.DeleteItem(id), NoContent);
}
