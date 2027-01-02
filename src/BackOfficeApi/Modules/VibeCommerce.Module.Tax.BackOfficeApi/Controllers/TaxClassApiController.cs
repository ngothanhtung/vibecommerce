using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Module.Tax.BackOffice.Services;
using VibeCommerce.Module.Tax.BackOffice.ViewModels;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.BackOffice.Security;

namespace VibeCommerce.Module.Tax.BackOfficeApi.Controllers;

[Area("Tax")]
// Vendors may read tax classes (product form); changes stay admin-only.
[Authorize]
[Route("api/tax-classes")]
public class TaxClassApiController(ITaxAdminService taxService) : Controller
{
    private readonly ITaxAdminService _taxService = taxService;

    /// <summary>Lists tax classes.</summary>
    [HttpGet]
    [ProducesResponseType<System.Collections.Generic.IList<TaxClassOption>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get() => Json(await _taxService.GetTaxClasses());

    /// <summary>Gets a tax class.</summary>
    [HttpGet("{id}")]
    [ProducesResponseType<TaxClassForm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(long id) => await _taxService.GetTaxClass(id) is { } model ? Json(model) : NotFound();

    /// <summary>Gets the tax class new products start with.</summary>
    [HttpGet("default")]
    [ProducesResponseType<TaxClassOption>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Default() => Ok(await _taxService.GetDefaultTaxClass());

    /// <summary>Creates a tax class.</summary>
    [RequirePermission(Permissions.StoreSettingsManage)]
    [HttpPost]
    [ProducesResponseType(StatusCodes.Status201Created)]
    public async Task<IActionResult> Post([FromBody] TaxClassForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        var id = await _taxService.CreateTaxClass(model);
        return CreatedAtAction(nameof(Get), new { id }, null);
    }

    /// <summary>Updates a tax class.</summary>
    [RequirePermission(Permissions.StoreSettingsManage)]
    [HttpPut("{id}")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> Put(long id, [FromBody] TaxClassForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return this.ToActionResult(await _taxService.UpdateTaxClass(id, model), Accepted);
    }

    /// <summary>Deletes a tax class.</summary>
    [RequirePermission(Permissions.StoreSettingsManage)]
    [HttpDelete("{id}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Delete(long id) => this.ToActionResult(await _taxService.DeleteTaxClass(id), NoContent);
}
