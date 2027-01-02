using System.Collections.Generic;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Infrastructure.Web.SmartTable;
using VibeCommerce.Module.Core.BackOffice.Services;
using VibeCommerce.Module.Core.BackOffice.ViewModels;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.BackOffice.Security;

namespace VibeCommerce.Module.Core.BackOfficeApi.Controllers;

[Area("Core")]
[Authorize]
[Route("api/states-provinces")]
public class StateOrProvinceApiController(ILocationAdminService locationService) : Controller
{
    private readonly ILocationAdminService _locationService = locationService;

    /// <summary>States and provinces of a country.</summary>
    [HttpGet("/api/countries/{countryId}/states-provinces")]
    [ProducesResponseType<IList<Option<long>>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> GetStatesOrProvinces(string countryId) => Ok(await _locationService.GetStatesOrProvinces(countryId));

    /// <summary>Lists states and provinces.</summary>
    [HttpGet]
    [ProducesResponseType<IList<Option<long>>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get() => Ok(await _locationService.GetStatesOrProvinces());

    /// <summary>A page of the states and provinces of a country.</summary>
    [HttpPost("grid")]
    [ProducesResponseType<SmartTableResult<StateOrProvinceListItem>>(StatusCodes.Status200OK)]
    public IActionResult List(string countryId, [FromBody] SmartTableParam param) => Json(_locationService.GetStateOrProvinceGrid(countryId, param));

    /// <summary>Gets a state or province.</summary>
    [HttpGet("{id}")]
    [ProducesResponseType<StateOrProvinceForm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(long id) => await _locationService.GetStateOrProvince(id) is { } model ? Json(model) : NotFound();

    /// <summary>Updates a state or province.</summary>
    [RequirePermission(Permissions.StoreSettingsManage)]
    [HttpPut("{id}")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> Put(long id, [FromBody] StateOrProvinceForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return this.ToActionResult(await _locationService.UpdateStateOrProvince(id, model), Accepted);
    }

    /// <summary>Creates a state or province.</summary>
    [RequirePermission(Permissions.StoreSettingsManage)]
    [HttpPost]
    [ProducesResponseType(StatusCodes.Status201Created)]
    public async Task<IActionResult> Post([FromBody] StateOrProvinceForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return this.ToActionResult(await _locationService.CreateStateOrProvince(model), id => CreatedAtAction(nameof(Get), new { id }, null));
    }

    /// <summary>Deletes a state or province.</summary>
    [RequirePermission(Permissions.StoreSettingsManage)]
    [HttpDelete("{id}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Delete(long id) => this.ToActionResult(await _locationService.DeleteStateOrProvince(id), NoContent);
}
