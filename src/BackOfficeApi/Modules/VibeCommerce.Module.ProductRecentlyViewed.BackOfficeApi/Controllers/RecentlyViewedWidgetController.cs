using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Module.Core.BackOffice.Services;
using VibeCommerce.Module.ProductRecentlyViewed.BackOffice.ViewModels;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.BackOffice.Security;

namespace VibeCommerce.Module.ProductRecentlyViewed.BackOfficeApi.Controllers;

[Area("ProductRecentlyViewed")]
[Authorize]
[Route("api/recently-viewed-widgets")]
public class RecentlyViewedWidgetApiController(IWidgetFormService<RecentlyViewedWidgetForm> widgetService) : Controller
{
    private readonly IWidgetFormService<RecentlyViewedWidgetForm> _widgetService = widgetService;

    /// <summary>Gets a recently viewed products widget.</summary>
    [HttpGet("{id}")]
    [ProducesResponseType<RecentlyViewedWidgetForm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(long id) => await _widgetService.Get(id) is { } model ? Json(model) : NotFound();

    /// <summary>Creates a recently viewed products widget.</summary>
    [RequirePermission(Permissions.WidgetsManage)]
    [HttpPost]
    [ProducesResponseType(StatusCodes.Status201Created)]
    public async Task<IActionResult> Post([FromBody] RecentlyViewedWidgetForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return this.ToActionResult(await _widgetService.Create(model), id => CreatedAtAction(nameof(Get), new { id }, null));
    }

    /// <summary>Updates a recently viewed products widget.</summary>
    [RequirePermission(Permissions.WidgetsManage)]
    [HttpPut("{id}")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> Put(long id, [FromBody] RecentlyViewedWidgetForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return this.ToActionResult(await _widgetService.Update(id, model), Accepted);
    }
}
