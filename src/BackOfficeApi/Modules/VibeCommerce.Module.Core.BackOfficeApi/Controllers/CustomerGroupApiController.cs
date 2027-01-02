using System.Collections.Generic;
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

[Area("Core")]
[Authorize]
[Route("api/customergroups")]
public class CustomerGroupApiController(ICustomerGroupAdminService customerGroupService) : Controller
{
    private readonly ICustomerGroupAdminService _customerGroupService = customerGroupService;

    /// <summary>A page of customer groups, filtered and sorted.</summary>
    [HttpPost("grid")]
    [ProducesResponseType<SmartTableResult<CustomerGroupListItem>>(StatusCodes.Status200OK)]
    public IActionResult List([FromBody] SmartTableParam param) => Json(_customerGroupService.GetGrid(param));

    /// <summary>Lists customer groups.</summary>
    [HttpGet]
    [ProducesResponseType<IList<Option<long>>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get() => Json(await _customerGroupService.GetAll());

    /// <summary>Gets a customer group.</summary>
    [HttpGet("{id}")]
    [ProducesResponseType<CustomerGroupForm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(long id) => await _customerGroupService.Get(id) is { } model ? Json(model) : NotFound();

    /// <summary>Creates a customer group.</summary>
    [RequirePermission(Permissions.CustomersManage)]
    [HttpPost]
    [ProducesResponseType(StatusCodes.Status201Created)]
    public async Task<IActionResult> Post([FromBody] CustomerGroupForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        var id = await _customerGroupService.Create(model);
        return CreatedAtAction(nameof(Get), new { id }, null);
    }

    /// <summary>Updates a customer group.</summary>
    [RequirePermission(Permissions.CustomersManage)]
    [HttpPut("{id}")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> Put(long id, [FromBody] CustomerGroupForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return this.ToActionResult(await _customerGroupService.Update(id, model), Accepted);
    }

    /// <summary>Deletes a customer group.</summary>
    [RequirePermission(Permissions.CustomersManage)]
    [HttpDelete("{id}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Delete(long id) => this.ToActionResult(await _customerGroupService.Delete(id), NoContent);
}
