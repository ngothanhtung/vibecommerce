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
[Authorize]
[Route("api/tax-rates")]
public class TaxRateApiController(ITaxAdminService taxService) : Controller
{
    private readonly ITaxAdminService _taxService = taxService;

    /// <summary>Lists tax rates.</summary>
    [HttpGet]
    [ProducesResponseType<System.Collections.Generic.IList<TaxRateListItem>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get() => Json(await _taxService.GetTaxRates());

    /// <summary>The tax rates as a CSV file.</summary>
    [HttpGet("export")]
    [ProducesResponseType<FileContentResult>(StatusCodes.Status200OK, "text/csv")]
    public async Task<IActionResult> Export() => File(await _taxService.ExportTaxRates(), "text/csv", "tax-rates.csv");

    /// <summary>Gets a tax rate.</summary>
    [HttpGet("{id}")]
    [ProducesResponseType<TaxRateForm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(long id) => await _taxService.GetTaxRate(id) is { } model ? Json(model) : NotFound();

    /// <summary>Creates a tax rate.</summary>
    [RequirePermission(Permissions.StoreSettingsManage)]
    [HttpPost]
    [ProducesResponseType(StatusCodes.Status201Created)]
    public async Task<IActionResult> Post([FromBody] TaxRateForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        var id = await _taxService.CreateTaxRate(model);
        return CreatedAtAction(nameof(Get), new { id }, null);
    }

    /// <summary>Updates a tax rate.</summary>
    [RequirePermission(Permissions.StoreSettingsManage)]
    [HttpPut("{id}")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> Put(long id, [FromBody] TaxRateForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return this.ToActionResult(await _taxService.UpdateTaxRate(id, model), Accepted);
    }

    /// <summary>Deletes a tax rate.</summary>
    [RequirePermission(Permissions.StoreSettingsManage)]
    [HttpDelete("{id}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Delete(long id) => this.ToActionResult(await _taxService.DeleteTaxRate(id), NoContent);

    /// <summary>Adds tax rates from a CSV file.</summary>
    [RequirePermission(Permissions.StoreSettingsManage)]
    [HttpPost("import")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Import([FromForm] TaxRateImportForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        using var csv = model.CsvFile.OpenReadStream();
        await _taxService.ImportTaxRates(csv, model.IncludeHeader, model.CsvDelimiter);
        return NoContent();
    }
}
