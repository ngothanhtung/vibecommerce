using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Module.Orders.BackOffice.Services;
using VibeCommerce.Module.Orders.BackOffice.ViewModels;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.BackOffice.Security;

namespace VibeCommerce.Module.Orders.BackOfficeApi.Controllers;

/// <summary>Choices of the return form's action list (translated through api/content-translations/return-request-action/{id}).</summary>
[Area("Orders")]
[Authorize]
[Route("api/return-request-actions")]
public class ReturnRequestActionApiController(IReturnRequestAdminService service) : Controller
{
    private readonly IReturnRequestAdminService _service = service;

    /// <summary>Lists requested actions offered on the return form.</summary>
    [HttpGet]
    [ProducesResponseType<System.Collections.Generic.IList<ReturnRequestListOption>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get() => Json(await _service.GetActions());

    /// <summary>Gets a requested action.</summary>
    [HttpGet("{id:long}")]
    [ProducesResponseType<ReturnRequestListOption>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(long id) => await _service.GetAction(id) is { } model ? Json(model) : NotFound();

    /// <summary>Creates a requested action.</summary>
    [RequirePermission(Permissions.ReturnsManage)]
    [HttpPost]
    [ProducesResponseType<CreatedId>(StatusCodes.Status201Created)]
    public async Task<IActionResult> Post([FromBody] ReturnRequestListOptionForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        var id = await _service.CreateAction(model);
        return CreatedAtAction(nameof(Get), new { id }, new { id });
    }

    /// <summary>Updates a requested action.</summary>
    [RequirePermission(Permissions.ReturnsManage)]
    [HttpPut("{id:long}")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> Put(long id, [FromBody] ReturnRequestListOptionForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return this.ToActionResult(await _service.UpdateAction(id, model), Accepted);
    }

    /// <summary>Deletes a requested action.</summary>
    [RequirePermission(Permissions.ReturnsManage)]
    [HttpDelete("{id:long}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Delete(long id) => this.ToActionResult(await _service.DeleteAction(id), NoContent);
}
