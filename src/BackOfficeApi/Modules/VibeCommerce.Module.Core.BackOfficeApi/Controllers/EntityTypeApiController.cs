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
[Route("api/entity-types")]
public class EntityTypeApiController(ILookupAdminService lookupService) : Controller
{
    private readonly ILookupAdminService _lookupService = lookupService;

    /// <summary>Entity types a menu item can link to.</summary>
    [HttpGet("menuable")]
    [ProducesResponseType<IList<Option<string>>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> GetMenuable() => Ok(await _lookupService.GetMenuableEntityTypes());
}
