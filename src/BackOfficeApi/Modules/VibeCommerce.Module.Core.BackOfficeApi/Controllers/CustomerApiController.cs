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

/// <summary>Customer accounts (registered and guests); staff accounts are under api/staff.</summary>
[Area("Core")]
[RequirePermission(Permissions.CustomersView, Permissions.OrdersManage)]
[Route("api/customers")]
public class CustomerApiController(ICustomerAdminService customerService) : Controller
{
    private readonly ICustomerAdminService _customerService = customerService;

    /// <summary>Customer picker: also open to staff creating orders.</summary>
    [HttpGet("quick-search")]
    [ProducesResponseType<System.Collections.Generic.IList<UserQuickSearchItem>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> QuickSearch(UserSearchOption searchOption) => Ok(await _customerService.QuickSearch(searchOption));

    /// <summary>A page of customers, filtered and sorted.</summary>
    [RequirePermission(Permissions.CustomersView)]
    [HttpPost("grid")]
    [ProducesResponseType<SmartTableResult<CustomerListItem>>(StatusCodes.Status200OK)]
    public IActionResult List([FromBody] SmartTableParam param) => Json(_customerService.GetGrid(param));

    /// <summary>Gets a customer.</summary>
    [RequirePermission(Permissions.CustomersView)]
    [HttpGet("{id}")]
    [ProducesResponseType<CustomerForm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(long id) => await _customerService.Get(id) is { } model ? Json(model) : NotFound();

    /// <summary>The delivery addresses a customer saved.</summary>
    [HttpGet("{id}/addresses")]
    [ProducesResponseType<System.Collections.Generic.IList<CustomerAddressItem>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Addresses(long id) => await _customerService.GetAddresses(id) is { } addresses ? Json(addresses) : NotFound();

    /// <summary>Creates a customer.</summary>
    [RequirePermission(Permissions.CustomersManage)]
    [HttpPost]
    [ProducesResponseType(StatusCodes.Status201Created)]
    public async Task<IActionResult> Post([FromBody] CustomerForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return this.ToActionResult(await _customerService.Create(model), id => CreatedAtAction(nameof(Get), new { id }, null));
    }

    /// <summary>Creates a customer from a name and a phone number, without a password. Also open to staff creating orders.</summary>
    [RequirePermission(Permissions.CustomersManage, Permissions.OrdersManage)]
    [HttpPost("quick")]
    [ProducesResponseType<UserQuickSearchItem>(StatusCodes.Status200OK)]
    public async Task<IActionResult> QuickCreate([FromBody] QuickCustomerForm model) =>
        this.ToActionResult(await _customerService.QuickCreate(model), Ok);

    /// <summary>Updates a customer.</summary>
    [RequirePermission(Permissions.CustomersManage)]
    [HttpPut("{id}")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> Put(long id, [FromBody] CustomerForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return this.ToActionResult(await _customerService.Update(id, model), Accepted);
    }

    /// <summary>Deletes a customer.</summary>
    [RequirePermission(Permissions.CustomersManage)]
    [HttpDelete("{id}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Delete(long id) => this.ToActionResult(await _customerService.Delete(id), NoContent);
}
