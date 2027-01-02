using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Infrastructure.Web.SmartTable;
using VibeCommerce.Module.Core.BackOffice.Security;
using VibeCommerce.Module.Orders.BackOffice.Services;
using VibeCommerce.Module.Orders.BackOffice.ViewModels;

namespace VibeCommerce.Module.Orders.BackOfficeApi.Controllers;

/// <summary>Orders staff saved before finishing them (see <see cref="IDraftOrderAdminService"/>).</summary>
[Area("Orders")]
[RequirePermission(Permissions.OrdersManage)]
[Route("api/draft-orders")]
public class DraftOrderApiController(IDraftOrderAdminService draftService) : Controller
{
    private readonly IDraftOrderAdminService _draftService = draftService;

    /// <summary>A page of draft orders, filtered and sorted.</summary>
    [HttpPost("grid")]
    [ProducesResponseType<SmartTableResult<DraftOrderGridItem>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> List([FromBody] SmartTableParam param) => Json(await _draftService.GetGrid(param));

    /// <summary>Gets a draft order with its customer and products as they are now.</summary>
    [HttpGet("{id:long}")]
    [ProducesResponseType<DraftOrderDetail>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(long id) => this.ToActionResult(await _draftService.Get(id), model => Json(model));

    /// <summary>Saves a new draft order.</summary>
    [HttpPost]
    [ProducesResponseType<CreatedId>(StatusCodes.Status201Created)]
    public async Task<IActionResult> Create([FromBody] DraftOrderForm model) =>
        ModelState.IsValid ? this.ToActionResult(await _draftService.Create(model), id => Created($"/api/draft-orders/{id}", new { id })) : BadRequest(ModelState);

    /// <summary>Saves a draft order that has not become an order.</summary>
    [HttpPut("{id:long}")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> Update(long id, [FromBody] DraftOrderForm model) =>
        ModelState.IsValid ? this.ToActionResult(await _draftService.Update(id, model), Accepted) : BadRequest(ModelState);

    /// <summary>Deletes a draft order; the order it became stays.</summary>
    [HttpDelete("{id:long}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Delete(long id) => this.ToActionResult(await _draftService.Delete(id), NoContent);
}
