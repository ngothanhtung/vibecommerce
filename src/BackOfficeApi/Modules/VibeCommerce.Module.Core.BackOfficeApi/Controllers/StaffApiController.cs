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

/// <summary>Back-office staff accounts.</summary>
[Area("Core")]
[RequirePermission(Permissions.StaffView)]
[NoApiKeys]
[Route("api/staff")]
public class StaffApiController(IStaffAdminService staffService) : Controller
{
    private readonly IStaffAdminService _staffService = staffService;

    /// <summary>A page of staff accounts, filtered and sorted.</summary>
    [HttpPost("grid")]
    [ProducesResponseType<SmartTableResult<StaffListItem>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> List([FromBody] SmartTableParam param) => Json(await _staffService.GetGrid(param));

    /// <summary>Gets a staff account.</summary>
    [HttpGet("{id}")]
    [ProducesResponseType<StaffForm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(long id) => await _staffService.Get(id) is { } model ? Json(model) : NotFound();

    /// <summary>Creates a staff account.</summary>
    [RequirePermission(Permissions.StaffManage)]
    [HttpPost]
    [ProducesResponseType<StaffCreated>(StatusCodes.Status201Created)]
    public async Task<IActionResult> Post([FromBody] StaffForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return this.ToActionResult(await _staffService.Create(model), created => CreatedAtAction(nameof(Get), new { id = created.Id }, created));
    }

    /// <summary>Updates a staff account.</summary>
    [RequirePermission(Permissions.StaffManage)]
    [HttpPut("{id}")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> Put(long id, [FromBody] StaffForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return this.ToActionResult(await _staffService.Update(id, model), Accepted);
    }

    /// <summary>Deletes a staff account.</summary>
    [RequirePermission(Permissions.StaffManage)]
    [HttpDelete("{id}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Delete(long id) => this.ToActionResult(await _staffService.Delete(id), NoContent);

    /// <summary>Ends every session of the account within a minute.</summary>
    [RequirePermission(Permissions.StaffManage)]
    [HttpPost("{id}/sign-out")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> SignOutEverywhere(long id) => this.ToActionResult(await _staffService.SignOutEverywhere(id), NoContent);

    /// <summary>Emails a link to set a new password (the invitation again while the account has none).</summary>
    [RequirePermission(Permissions.StaffManage)]
    [HttpPost("{id}/password-reset")]
    [ProducesResponseType<AccountEmailSent>(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> SendPasswordReset(long id) => this.ToActionResult(await _staffService.SendPasswordReset(id), sent => Accepted(sent));

    /// <summary>Turns two-step sign-in off (lost phone).</summary>
    [RequirePermission(Permissions.StaffManage)]
    [HttpPost("{id}/two-factor/reset")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> ResetTwoFactor(long id) => this.ToActionResult(await _staffService.ResetTwoFactor(id), NoContent);
}
