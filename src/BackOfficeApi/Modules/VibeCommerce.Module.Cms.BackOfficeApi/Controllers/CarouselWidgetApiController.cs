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

/// <summary>Carousel widgets, posted as multipart forms (one uploaded image per slide: items[i][uploadImage]).</summary>
[Area("Cms")]
[Authorize]
[Route("api/carousel-widgets")]
[ApiController]
public class CarouselWidgetApiController(IWidgetFormService<CarouselWidgetForm> widgetService) : ControllerBase
{
    private readonly IWidgetFormService<CarouselWidgetForm> _widgetService = widgetService;

    /// <summary>Gets a carousel widget.</summary>
    [HttpGet("{id}")]
    public async Task<ActionResult<CarouselWidgetForm>> Get(long id) => await _widgetService.Get(id) is { } model ? model : NotFound();

    /// <summary>Creates a carousel widget.</summary>
    [RequirePermission(Permissions.WidgetsManage)]
    [HttpPost]
    [ProducesResponseType(StatusCodes.Status201Created)]
    public async Task<IActionResult> Post([FromForm] CarouselWidgetForm model) =>
        this.ToActionResult(await _widgetService.Create(BindUploads(model)), id => CreatedAtAction(nameof(Get), new { id }, null));

    /// <summary>Updates a carousel widget.</summary>
    [RequirePermission(Permissions.WidgetsManage)]
    [HttpPut("{id}")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> Put(long id, [FromForm] CarouselWidgetForm model) =>
        this.ToActionResult(await _widgetService.Update(id, BindUploads(model)), Accepted);

    private CarouselWidgetForm BindUploads(CarouselWidgetForm model)
    {
        for (var i = 0; i < model.Items.Count; i++)
        {
            model.Items[i].UploadImage = Request.Form.Files[$"items[{i}][uploadImage]"];
        }

        return model;
    }
}
