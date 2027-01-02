using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Infrastructure.Web.SmartTable;
using VibeCommerce.Module.Core.BackOffice.Security;
using VibeCommerce.Module.Core.BackOffice.ViewModels;
using VibeCommerce.Module.Shipments.BackOffice.Services;

namespace VibeCommerce.Module.Shipments.BackOfficeApi.Controllers;

/// <summary>
/// The store's shippers (shipper portal accounts). They sign in at <c>/shipper</c> on the storefront, never here; the admin
/// creates them, assigns manual shipments (<c>PUT api/shipments/{id}/shipper</c>, options for that picker: <c>GET api/shipments/shippers</c>) and records the cash they hand over.
/// </summary>
[Area("Shipments")]
[Authorize]
[Route("api/shippers")]
[RequirePermission(Permissions.ShippersView, Permissions.ShippersManage)]
public class ShipperApiController(IShipperAdminService shippers) : Controller
{
    private readonly IShipperAdminService _shippers = shippers;

    /// <summary>A page of shipper accounts, filtered and sorted.</summary>
    [HttpPost("grid")]
    [ProducesResponseType<SmartTableResult<BackOffice.ViewModels.ShipperListItem>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> List([FromBody] SmartTableParam param) => Json(await _shippers.GetGrid(param));

    /// <summary>Gets a shipper account.</summary>
    [HttpGet("{id}")]
    [ProducesResponseType<PortalAccountForm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(long id) => await _shippers.Get(id) is { } model ? Json(model) : NotFound();

    /// <summary>Creates a shipper account.</summary>
    [RequirePermission(Permissions.ShippersManage)]
    [HttpPost]
    [ProducesResponseType<StaffCreated>(StatusCodes.Status201Created)]
    public async Task<IActionResult> Post([FromBody] PortalAccountForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return this.ToActionResult(await _shippers.Create(model), created => CreatedAtAction(nameof(Get), new { id = created.Id }, created));
    }

    /// <summary>Updates a shipper account.</summary>
    [RequirePermission(Permissions.ShippersManage)]
    [HttpPut("{id}")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> Put(long id, [FromBody] PortalAccountForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return this.ToActionResult(await _shippers.Update(id, model), Accepted);
    }

    /// <summary>Deletes a shipper account.</summary>
    [RequirePermission(Permissions.ShippersManage)]
    [HttpDelete("{id}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Delete(long id) => this.ToActionResult(await _shippers.Delete(id), NoContent);

    /// <summary>Ends every session of the shipper.</summary>
    [RequirePermission(Permissions.ShippersManage)]
    [HttpPost("{id}/sign-out")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> SignOutEverywhere(long id) => this.ToActionResult(await _shippers.SignOutEverywhere(id), NoContent);

    /// <summary>Emails the shipper a link to set a new password.</summary>
    [RequirePermission(Permissions.ShippersManage)]
    [HttpPost("{id}/password-reset")]
    [ProducesResponseType<AccountEmailSent>(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> PasswordReset(long id) => this.ToActionResult(await _shippers.SendPasswordReset(id), sent => Accepted(sent));
}
