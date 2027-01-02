using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Module.Core.BackOffice.Security;
using VibeCommerce.Module.Core.BackOffice.Services;
using VibeCommerce.Module.Core.BackOffice.ViewModels;
using VibeCommerce.Module.Core.Models;

namespace VibeCommerce.Module.Vendors.BackOfficeApi.Controllers;

/// <summary>
/// Seller portal accounts (<see cref="AccountType.Vendor"/>): they sign in at <c>/vendor</c> on the storefront, never here.
/// Lists per vendor: <c>GET api/vendors/{vendorId}/accounts</c>.
/// </summary>
[Area("Vendors")]
[Authorize]
[RequirePermission(Permissions.VendorsView, Permissions.VendorsManage)]
public class VendorAccountApiController(IPortalAccountAdminService accounts) : Controller
{
    private readonly IPortalAccountAdminService _accounts = accounts;

    /// <summary>Accounts of a vendor.</summary>
    [HttpGet("api/vendors/{vendorId}/accounts")]
    [ProducesResponseType<System.Collections.Generic.IList<PortalAccountItem>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> List(long vendorId) => Json(await _accounts.GetVendorAccounts(vendorId));

    /// <summary>Gets a vendor account.</summary>
    [HttpGet("api/vendor-accounts/{id}")]
    [ProducesResponseType<PortalAccountForm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(long id) => await _accounts.Get(AccountType.Vendor, id) is { } model ? Json(model) : NotFound();

    /// <summary>Creates an account for a vendor.</summary>
    [RequirePermission(Permissions.VendorsManage)]
    [HttpPost("api/vendor-accounts")]
    [ProducesResponseType<StaffCreated>(StatusCodes.Status201Created)]
    public async Task<IActionResult> Post([FromBody] PortalAccountForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return this.ToActionResult(await _accounts.Create(AccountType.Vendor, model), created => CreatedAtAction(nameof(Get), new { id = created.Id }, created));
    }

    /// <summary>Updates a vendor account.</summary>
    [RequirePermission(Permissions.VendorsManage)]
    [HttpPut("api/vendor-accounts/{id}")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> Put(long id, [FromBody] PortalAccountForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return this.ToActionResult(await _accounts.Update(AccountType.Vendor, id, model), Accepted);
    }

    /// <summary>Deletes a vendor account.</summary>
    [RequirePermission(Permissions.VendorsManage)]
    [HttpDelete("api/vendor-accounts/{id}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Delete(long id) => this.ToActionResult(await _accounts.Delete(AccountType.Vendor, id), NoContent);

    /// <summary>Ends every session of the account.</summary>
    [RequirePermission(Permissions.VendorsManage)]
    [HttpPost("api/vendor-accounts/{id}/sign-out")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> SignOutEverywhere(long id) => this.ToActionResult(await _accounts.SignOutEverywhere(AccountType.Vendor, id), NoContent);

    /// <summary>Emails the account a link to set a new password.</summary>
    [RequirePermission(Permissions.VendorsManage)]
    [HttpPost("api/vendor-accounts/{id}/password-reset")]
    [ProducesResponseType<AccountEmailSent>(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> PasswordReset(long id) => this.ToActionResult(await _accounts.SendPasswordReset(AccountType.Vendor, id), sent => Accepted(sent));
}
