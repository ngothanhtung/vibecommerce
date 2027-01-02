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
[Route("api/districts")]
public class DistrictApiController(ILocationAdminService locationService) : Controller
{
    private readonly ILocationAdminService _locationService = locationService;

    /// <summary>Districts (wards in Vietnam) of a state or province.</summary>
    [HttpGet("/api/states-provinces/{stateOrProvinceId}/districts")]
    [ProducesResponseType<IList<Option<long>>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> GetDistricts(long stateOrProvinceId) => Json(await _locationService.GetDistricts(stateOrProvinceId));
}
