using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Module.SampleData.Services;
using VibeCommerce.Module.SampleData.ViewModels;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.BackOffice.Security;

namespace VibeCommerce.Module.SampleData.BackOfficeApi.Controllers;

/// <summary>Replaces the whole catalog/content with one of the bundled sample data sets (admin only).</summary>
[ApiController]
[RequirePermission(Permissions.SampleData)]
[Route("api/sample-data")]
public class SampleDataApiController(ISampleDataService sampleDataService) : ControllerBase
{
    private readonly ISampleDataService _sampleDataService = sampleDataService;

    public class SampleDataSets
    {
        public System.Collections.Generic.IList<string> Industries { get; set; }
    }

    /// <summary>Sample data sets that can be loaded.</summary>
    [HttpGet]
    [ProducesResponseType<SampleDataSets>(StatusCodes.Status200OK)]
    public IActionResult Get() => Ok(new SampleDataSets { Industries = _sampleDataService.GetAvailableIndustries() });

    /// <summary>Replaces the products, orders and content of the store with a sample data set.</summary>
    [HttpPost("reset")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Reset([FromBody] SampleDataOption model)
    {
        if (model == null || !_sampleDataService.GetAvailableIndustries().Contains(model.Industry))
        {
            return BadRequest(new { error = "Unknown sample data set." });
        }

        await _sampleDataService.ResetToSampleData(model);
        return NoContent();
    }
}
