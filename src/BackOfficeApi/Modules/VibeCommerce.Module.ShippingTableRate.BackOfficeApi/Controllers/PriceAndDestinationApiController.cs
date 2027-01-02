using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Module.ShippingTableRate.BackOffice.Services;
using VibeCommerce.Module.ShippingTableRate.BackOffice.ViewModels;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.BackOffice.Security;

namespace VibeCommerce.Module.ShippingTableRate.BackOfficeApi.Controllers;

[Area("ShippingTableRate")]
[RequirePermission(Permissions.StoreSettingsManage)]
[Route("api/shippings/table-rate/price-destinations")]
public class PriceAndDestinationApiController(IPriceAndDestinationAdminService priceAndDestinationService) : Controller
{
    private readonly IPriceAndDestinationAdminService _priceAndDestinationService = priceAndDestinationService;

    /// <summary>Lists table rates (shipping price by destination and order amount).</summary>
    [HttpGet]
    [ProducesResponseType<System.Collections.Generic.IList<PriceAndDestinationForm>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get() => Ok(await _priceAndDestinationService.GetAll());

    /// <summary>Gets a table rate.</summary>
    [HttpGet("{id}")]
    [ProducesResponseType<PriceAndDestinationForm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(long id) => Ok(await _priceAndDestinationService.Get(id));

    /// <summary>Creates a table rate.</summary>
    [HttpPost]
    [ProducesResponseType<PriceAndDestinationForm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Post([FromBody] PriceAndDestinationForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return Ok(await _priceAndDestinationService.Create(model));
    }

    /// <summary>Updates a table rate.</summary>
    [HttpPut("{id}")]
    [ProducesResponseType<PriceAndDestinationForm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Put(long id, [FromBody] PriceAndDestinationForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return await _priceAndDestinationService.Update(id, model) is { } saved ? Ok(saved) : NotFound();
    }

    /// <summary>Deletes a table rate.</summary>
    [HttpDelete("{id}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Delete(long id) => this.ToActionResult(await _priceAndDestinationService.Delete(id), NoContent);
}
