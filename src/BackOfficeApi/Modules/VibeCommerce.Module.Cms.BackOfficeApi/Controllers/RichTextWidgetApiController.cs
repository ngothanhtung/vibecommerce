using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Module.Cms.BackOffice.ViewModels;
using VibeCommerce.Module.Core.BackOffice.Services;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.BackOffice.Security;

namespace VibeCommerce.Module.Cms.BackOfficeApi.Controllers;

/// <summary>Rich text widgets ("Nội dung tự do"): content from the editor plus layout options.</summary>
[Area("Cms")]
[Authorize]
[Route("api/rich-text-widgets")]
public class RichTextWidgetApiController(IWidgetFormService<RichTextWidgetForm> widgetService) : Controller
{
    private readonly IWidgetFormService<RichTextWidgetForm> _widgetService = widgetService;

    /// <summary>Gets a rich text widget.</summary>
    [HttpGet("{id}")]
    [ProducesResponseType<RichTextWidgetForm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(long id) => await _widgetService.Get(id) is { } model ? Json(model) : NotFound();

    /// <summary>Creates a rich text widget.</summary>
    [RequirePermission(Permissions.WidgetsManage)]
    [HttpPost]
    [ProducesResponseType(StatusCodes.Status201Created)]
    public async Task<IActionResult> Post([FromBody] RichTextWidgetForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return this.ToActionResult(await _widgetService.Create(model), id => CreatedAtAction(nameof(Get), new { id }, null));
    }

    /// <summary>Updates a rich text widget.</summary>
    [RequirePermission(Permissions.WidgetsManage)]
    [HttpPut("{id}")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> Put(long id, [FromBody] RichTextWidgetForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return this.ToActionResult(await _widgetService.Update(id, model), Accepted);
    }
}
