using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Module.Core.BackOffice.Security;
using VibeCommerce.Module.Shipments.BackOffice.Services;
using VibeCommerce.Module.Shipments.BackOffice.ViewModels;
using VibeCommerce.Module.Shipments.Services;

namespace VibeCommerce.Module.Shipments.BackOfficeApi.Controllers;

/// <summary>GHN / GrabExpress connections and the shipment tracking settings.</summary>
[Area("Shipments")]
[RequirePermission(Permissions.StoreSettingsManage)]
[Route("api/shipping-carriers")]
public class ShippingCarrierApiController(ICarrierSettingsAdminService settingsService) : Controller
{
    private readonly ICarrierSettingsAdminService _settingsService = settingsService;

    /// <summary>Gets the GHN settings; secrets are masked.</summary>
    [HttpGet("ghn/settings")]
    [ProducesResponseType<GhnSettingsForm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> GetGhn() => Ok(await _settingsService.GetGhn());

    /// <summary>Saves the GHN settings; empty secrets keep the saved ones.</summary>
    [HttpPut("ghn/settings")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> SaveGhn([FromBody] GhnSettingsForm form) => this.ToActionResult(await _settingsService.SaveGhn(form), NoContent);

    /// <summary>Checks the GHN settings in the form against GHN.</summary>
    [HttpPost("ghn/test")]
    [ProducesResponseType<CarrierTestResult>(StatusCodes.Status200OK)]
    public async Task<IActionResult> TestGhn([FromBody] GhnSettingsForm form) => this.ToActionResult(await _settingsService.TestGhn(form), result => Ok(result));

    /// <summary>Gets the GrabExpress settings; secrets are masked.</summary>
    [HttpGet("grab/settings")]
    [ProducesResponseType<GrabSettingsForm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> GetGrab() => Ok(await _settingsService.GetGrab());

    /// <summary>Saves the GrabExpress settings; empty secrets keep the saved ones.</summary>
    [HttpPut("grab/settings")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> SaveGrab([FromBody] GrabSettingsForm form) => this.ToActionResult(await _settingsService.SaveGrab(form), NoContent);

    /// <summary>Checks the GrabExpress settings in the form against Grab.</summary>
    [HttpPost("grab/test")]
    [ProducesResponseType<CarrierTestResult>(StatusCodes.Status200OK)]
    public async Task<IActionResult> TestGrab([FromBody] GrabSettingsForm form) => this.ToActionResult(await _settingsService.TestGrab(form), result => Ok(result));

    /// <summary>Gets the shipment settings.</summary>
    [HttpGet("/api/shipments/settings")]
    [ProducesResponseType<ShipmentSettings>(StatusCodes.Status200OK)]
    public IActionResult GetSettings() => Ok(_settingsService.GetShipmentSettings());

    /// <summary>Saves the shipment settings.</summary>
    [HttpPut("/api/shipments/settings")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> SaveSettings([FromBody] ShipmentSettings settings) =>
        this.ToActionResult(await _settingsService.SaveShipmentSettings(settings), NoContent);
}

/// <summary>Map tiles and address search for staff (warehouse pins, drop-off points).</summary>
[Area("Shipments")]
[Authorize]
[Route("api/maps")]
public class MapApiController(IShipmentQueryService queries, IGeocoder geocoder) : Controller
{
    private readonly IShipmentQueryService _queries = queries;
    private readonly IGeocoder _geocoder = geocoder;

    /// <summary>Gets the map tiles and attribution to use.</summary>
    [HttpGet("settings")]
    [ProducesResponseType<MapSettingsVm>(StatusCodes.Status200OK)]
    public IActionResult Settings() => Ok(_queries.GetMapSettings());

    /// <summary>Finds the coordinates of an address.</summary>
    [HttpGet("geocode")]
    [ProducesResponseType<GeocodeResult[]>(StatusCodes.Status200OK)]
    [ProducesResponseType<System.Collections.Generic.IList<GeocodeResult>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Geocode(string q, string country = "vn")
    {
        if (string.IsNullOrWhiteSpace(q) || q.Trim().Length < 3)
        {
            return Ok(System.Array.Empty<GeocodeResult>());
        }

        return Ok(await _geocoder.Search(q.Trim()[..System.Math.Min(q.Trim().Length, 300)], country, 6));
    }
}
