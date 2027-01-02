using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Module.Pos.BackOffice.Services;
using VibeCommerce.Module.Pos.Security;

namespace VibeCommerce.Module.Pos.BackOfficeApi.Controllers;

/// <summary>
/// Restaurant set-up shared by every restaurant register ("Hệ thống > Bán tại quầy > Bếp và tuỳ chọn món"): kitchen stations and the
/// categories each one prepares, modifier groups (choices and add-ons of dishes).
/// </summary>
[Area("Pos")]
[RequirePermission(PosPermissions.View)]
[Route("api/pos-kitchen")]
public class PosKitchenApiController(IPosRestaurantAdminService restaurant) : Controller
{
    private readonly IPosRestaurantAdminService _restaurant = restaurant;

    /// <summary>Lists the kitchen stations.</summary>
    [HttpGet("stations")]
    [ProducesResponseType<System.Collections.Generic.IList<PosStationAdmin>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Stations() => Ok(await _restaurant.GetStations());

    /// <summary>Creates a kitchen station.</summary>
    [HttpPost("stations")]
    [RequirePermission(PosPermissions.Manage)]
    [ProducesResponseType<CreatedId>(StatusCodes.Status200OK)]
    public async Task<IActionResult> CreateStation([FromBody] PosStationForm form) =>
        this.ToActionResult(await _restaurant.CreateStation(form), id => Ok(new { id }));

    /// <summary>Updates a kitchen station.</summary>
    [HttpPut("stations/{id:long}")]
    [RequirePermission(PosPermissions.Manage)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> UpdateStation(long id, [FromBody] PosStationForm form) =>
        this.ToActionResult(await _restaurant.UpdateStation(id, form), NoContent);

    /// <summary>Deletes a kitchen station.</summary>
    [HttpDelete("stations/{id:long}")]
    [RequirePermission(PosPermissions.Manage)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> DeleteStation(long id) => this.ToActionResult(await _restaurant.DeleteStation(id), NoContent);

    /// <summary>Lists the modifier groups (add-ons and choices of dishes).</summary>
    [HttpGet("modifier-groups")]
    [ProducesResponseType<System.Collections.Generic.IList<PosModifierGroupAdmin>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> ModifierGroups() => Ok(await _restaurant.GetModifierGroups());

    /// <summary>Creates a modifier group.</summary>
    [HttpPost("modifier-groups")]
    [RequirePermission(PosPermissions.Manage)]
    [ProducesResponseType<CreatedId>(StatusCodes.Status200OK)]
    public async Task<IActionResult> CreateModifierGroup([FromBody] PosModifierGroupForm form) =>
        this.ToActionResult(await _restaurant.CreateModifierGroup(form), id => Ok(new { id }));

    /// <summary>Updates a modifier group.</summary>
    [HttpPut("modifier-groups/{id:long}")]
    [RequirePermission(PosPermissions.Manage)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> UpdateModifierGroup(long id, [FromBody] PosModifierGroupForm form) =>
        this.ToActionResult(await _restaurant.UpdateModifierGroup(id, form), NoContent);

    /// <summary>Deletes a modifier group.</summary>
    [HttpDelete("modifier-groups/{id:long}")]
    [RequirePermission(PosPermissions.Manage)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> DeleteModifierGroup(long id) => this.ToActionResult(await _restaurant.DeleteModifierGroup(id), NoContent);
}
