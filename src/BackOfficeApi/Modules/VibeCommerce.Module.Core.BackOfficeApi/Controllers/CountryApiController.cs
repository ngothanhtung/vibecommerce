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
[Route("api/countries")]
public class CountryApiController(ILocationAdminService locationService) : Controller
{
    private readonly ILocationAdminService _locationService = locationService;

    /// <summary>Lists countries, optionally only those shipped to.</summary>
    [HttpGet]
    [ProducesResponseType<IList<Option<string>>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get([FromQuery] bool? shippingEnabled) => Json(await _locationService.GetCountries(shippingEnabled));

    /// <summary>A page of countries, filtered and sorted.</summary>
    [HttpPost("grid")]
    [ProducesResponseType<SmartTableResult<CountryListItem>>(StatusCodes.Status200OK)]
    public IActionResult List([FromBody] SmartTableParam param) => Json(_locationService.GetCountryGrid(param));

    /// <summary>Gets a country.</summary>
    [HttpGet("{id}")]
    [ProducesResponseType<CountryForm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(string id) => await _locationService.GetCountry(id) is { } model ? Json(model) : NotFound();

    /// <summary>Updates a country.</summary>
    [RequirePermission(Permissions.StoreSettingsManage)]
    [HttpPut("{id}")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> Put(string id, [FromBody] CountryForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return this.ToActionResult(await _locationService.UpdateCountry(id, model), Accepted);
    }

    /// <summary>Creates a country.</summary>
    [RequirePermission(Permissions.StoreSettingsManage)]
    [HttpPost]
    [ProducesResponseType(StatusCodes.Status201Created)]
    public async Task<IActionResult> Post([FromBody] CountryForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        var id = await _locationService.CreateCountry(model);
        return CreatedAtAction(nameof(Get), new { id }, null);
    }

    /// <summary>Deletes a country.</summary>
    [RequirePermission(Permissions.StoreSettingsManage)]
    [HttpDelete("{id}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Delete(string id) => this.ToActionResult(await _locationService.DeleteCountry(id), NoContent);
}
