using System.Collections.Generic;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Infrastructure.Web.SmartTable;
using VibeCommerce.Module.Core.BackOffice.Services;
using VibeCommerce.Module.Core.BackOffice.ViewModels;

namespace VibeCommerce.Module.Core.BackOfficeApi.Controllers;

[Area("Core")]
[Authorize]
[Route("api/widgets")]
public class WidgetApiController(IWidgetAdminService widgetService) : Controller
{
    private readonly IWidgetAdminService _widgetService = widgetService;

    /// <summary>Widget types and the pages to create and edit them.</summary>
    [HttpGet]
    [ProducesResponseType<IList<WidgetTypeItem>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get() => Json(await _widgetService.GetWidgetTypes());
}
