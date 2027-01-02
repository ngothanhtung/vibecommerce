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

/// <summary>Hero widgets (home page banner), posted as multipart forms (optional image in uploadImage).</summary>
[Area("Cms")]
[Authorize]
[Route("api/hero-widgets")]
[ApiController]
public class HeroWidgetApiController(IWidgetFormService<HeroWidgetForm> widgetService) : ControllerBase
{
    private readonly IWidgetFormService<HeroWidgetForm> _widgetService = widgetService;

    /// <summary>Gets a hero widget.</summary>
    [HttpGet("{id}")]
    public async Task<ActionResult<HeroWidgetForm>> Get(long id) => await _widgetService.Get(id) is { } model ? model : NotFound();

    /// <summary>Creates a hero widget.</summary>
    [RequirePermission(Permissions.WidgetsManage)]
    [HttpPost]
    [ProducesResponseType(StatusCodes.Status201Created)]
    public async Task<IActionResult> Post([FromForm] HeroWidgetForm model) =>
        this.ToActionResult(await _widgetService.Create(BindUpload(model)), id => CreatedAtAction(nameof(Get), new { id }, null));

    /// <summary>Updates a hero widget.</summary>
    [RequirePermission(Permissions.WidgetsManage)]
    [HttpPut("{id}")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> Put(long id, [FromForm] HeroWidgetForm model) =>
        this.ToActionResult(await _widgetService.Update(id, BindUpload(model)), Accepted);

    private HeroWidgetForm BindUpload(HeroWidgetForm model)
    {
        model.UploadImage = Request.Form.Files["uploadImage"];
        return model;
    }
}
