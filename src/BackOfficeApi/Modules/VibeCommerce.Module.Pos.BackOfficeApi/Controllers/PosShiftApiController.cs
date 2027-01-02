using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Infrastructure.Web.SmartTable;
using VibeCommerce.Module.Pos.BackOffice.Services;
using VibeCommerce.Module.Pos.BackOffice.ViewModels;
using VibeCommerce.Module.Pos.Security;

namespace VibeCommerce.Module.Pos.BackOfficeApi.Controllers;

/// <summary>Shifts of the cash registers and their reports ("Bán hàng > Bán tại quầy > Ca bán hàng").</summary>
[Area("Pos")]
[RequirePermission(PosPermissions.View)]
[Route("api/pos-shifts")]
public class PosShiftApiController(IPosShiftAdminService shifts) : Controller
{
    private readonly IPosShiftAdminService _shifts = shifts;

    /// <summary>A page of shifts, filtered and sorted.</summary>
    [HttpPost("grid")]
    [ProducesResponseType<SmartTableResult<PosShiftListItem>>(StatusCodes.Status200OK)]
    public IActionResult Grid([FromBody] SmartTableParam param) => Json(_shifts.GetGrid(param));

    /// <summary>Registers and cashiers to filter shifts by.</summary>
    [HttpGet("options")]
    [ProducesResponseType<PosShiftFilterOptions>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Options() => Ok(await _shifts.GetFilterOptions());

    /// <summary>Gets a shift with its sales and cash movements.</summary>
    [HttpGet("{id:long}")]
    [ProducesResponseType<Services.PosShiftReport>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(long id) => this.ToActionResult(await _shifts.Get(id), Ok);

    /// <summary>Closes a shift a cashier left open, with the cash counted in the drawer.</summary>
    [HttpPost("{id:long}/close")]
    [RequirePermission(PosPermissions.Manage)]
    [ProducesResponseType<Services.PosShiftReport>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Close(long id, [FromBody] PosShiftCloseForm form)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return this.ToActionResult(await _shifts.Close(id, form), Ok);
    }
}
