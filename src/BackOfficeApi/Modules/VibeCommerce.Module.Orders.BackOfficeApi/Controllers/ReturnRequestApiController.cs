using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Infrastructure.Web.SmartTable;
using VibeCommerce.Module.Orders.BackOffice.Services;
using VibeCommerce.Module.Orders.BackOffice.ViewModels;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.BackOffice.Security;

namespace VibeCommerce.Module.Orders.BackOfficeApi.Controllers;

/// <summary>Sales &gt; Return requests.</summary>
[Area("Orders")]
[RequirePermission(Permissions.ReturnsView)]
[Route("api/return-requests")]
public class ReturnRequestApiController(IReturnRequestAdminService service) : Controller
{
    private readonly IReturnRequestAdminService _service = service;

    /// <summary>A page of return requests, filtered and sorted.</summary>
    [HttpPost("grid")]
    [ProducesResponseType<SmartTableResult<ReturnRequestGridItem>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Grid([FromBody] SmartTableParam param) => Json(await _service.GetGrid(param));

    /// <summary>Statuses of a return request, for pickers.</summary>
    [HttpGet("statuses")]
    [ProducesResponseType<System.Collections.Generic.IList<ReturnRequestStatusOption>>(StatusCodes.Status200OK)]
    public IActionResult Statuses() => Json(_service.GetStatuses());

    /// <summary>Gets a return request.</summary>
    [HttpGet("{id:long}")]
    [ProducesResponseType<ReturnRequestDetail>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(long id) => this.ToActionResult(await _service.Get(id), model => Json(model));

    /// <summary>Updates a return request.</summary>
    [RequirePermission(Permissions.ReturnsManage)]
    [HttpPut("{id:long}")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> Put(long id, [FromBody] ReturnRequestForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return this.ToActionResult(await _service.Update(id, model), Accepted);
    }

    /// <summary>Emails the customer the current status.</summary>
    [RequirePermission(Permissions.ReturnsManage)]
    [HttpPost("{id:long}/notify")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> Notify(long id) => this.ToActionResult(await _service.Notify(id), Accepted);

    /// <summary>Deletes a return request.</summary>
    [RequirePermission(Permissions.ReturnsManage)]
    [HttpDelete("{id:long}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Delete(long id) => this.ToActionResult(await _service.Delete(id), NoContent);
}
