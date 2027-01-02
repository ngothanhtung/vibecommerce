using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Infrastructure.Web.SmartTable;
using VibeCommerce.Module.Core.Services;
using VibeCommerce.Module.Orders.BackOffice.Services;
using VibeCommerce.Module.Orders.BackOffice.ViewModels;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.BackOffice.Security;

namespace VibeCommerce.Module.Orders.BackOfficeApi.Controllers;

/// <summary>Promotions &gt; Affiliates.</summary>
[Area("Orders")]
[RequirePermission(Permissions.AffiliatesView)]
[Route("api/affiliates")]
public class AffiliateApiController(IAffiliateAdminService service) : Controller
{
    private readonly IAffiliateAdminService _service = service;

    /// <summary>A page of affiliates, filtered and sorted.</summary>
    [HttpPost("grid")]
    [ProducesResponseType<SmartTableResult<AffiliateGridItem>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Grid([FromBody] SmartTableParam param) => Json(await _service.GetGrid(param));

    /// <summary>Gets an affiliate.</summary>
    [HttpGet("{id:long}")]
    [ProducesResponseType<AffiliateDetail>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(long id) => this.ToActionResult(await _service.Get(id), model => Json(model));

    /// <summary>Creates an affiliate.</summary>
    [RequirePermission(Permissions.AffiliatesManage)]
    [HttpPost]
    [ProducesResponseType<CreatedId>(StatusCodes.Status201Created)]
    public async Task<IActionResult> Post([FromBody] AffiliateForm model) =>
        this.ToActionResult(await _service.Create(model), id => CreatedAtAction(nameof(Get), new { id }, new { id }));

    /// <summary>Updates an affiliate.</summary>
    [RequirePermission(Permissions.AffiliatesManage)]
    [HttpPut("{id:long}")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> Put(long id, [FromBody] AffiliateForm model) => this.ToActionResult(await _service.Update(id, model), Accepted);

    /// <summary>Deletes an affiliate.</summary>
    [RequirePermission(Permissions.AffiliatesManage)]
    [HttpDelete("{id:long}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Delete(long id) => this.ToActionResult(await _service.Delete(id), NoContent);

    /// <summary>Customers the affiliate referred.</summary>
    [HttpPost("{id:long}/customers/grid")]
    [ProducesResponseType<SmartTableResult<AffiliateCustomerItem>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Customers(long id, [FromBody] SmartTableParam param) => this.ToActionResult(await _service.GetCustomers(id, param), model => Json(model));

    /// <summary>Top-level orders tagged with the affiliate.</summary>
    [HttpPost("{id:long}/orders/grid")]
    [ProducesResponseType<SmartTableResult<AffiliateOrderItem>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Orders(long id, [FromBody] SmartTableParam param) => this.ToActionResult(await _service.GetOrders(id, param), model => Json(model));

    /// <summary>Activates a pending, refused or suspended affiliate (emails a storefront applicant).</summary>
    [RequirePermission(Permissions.AffiliatesManage)]
    [HttpPost("{id:long}/approve")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Approve(long id) => this.ToActionResult(await _service.Approve(id), NoContent);

    /// <summary>Refuses a pending application { reason } (emails the applicant).</summary>
    [RequirePermission(Permissions.AffiliatesManage)]
    [HttpPost("{id:long}/reject")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Reject(long id, [FromBody] AffiliateDecisionForm model) => this.ToActionResult(await _service.Reject(id, model?.Reason), NoContent);

    /// <summary>Gets the affiliate program settings.</summary>
    [HttpGet("settings")]
    [ProducesResponseType<AffiliateSettings>(StatusCodes.Status200OK)]
    public IActionResult GetSettings() => Json(_service.GetSettings());

    /// <summary>Saves the affiliate program settings.</summary>
    [RequirePermission(Permissions.AffiliatesManage)]
    [HttpPut("settings")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> PutSettings([FromBody] AffiliateSettings model) => this.ToActionResult(await _service.SaveSettings(model), Accepted);

    /// <summary>Short links of the affiliate (with their storefront URL and opens).</summary>
    [HttpGet("{id:long}/short-links")]
    [ProducesResponseType<System.Collections.Generic.IList<AffiliateShortLinkItem>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> ShortLinks(long id) => this.ToActionResult(await _service.GetShortLinks(id), model => Json(model));

    /// <summary>Deletes a short link of the affiliate.</summary>
    [RequirePermission(Permissions.AffiliatesManage)]
    [HttpDelete("{id:long}/short-links/{linkId:long}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> DeleteShortLink(long id, long linkId) => this.ToActionResult(await _service.DeleteShortLink(id, linkId), NoContent);

    /// <summary>Program overview of a number of store-local days against the same number of days before.</summary>
    [HttpGet("dashboard")]
    [ProducesResponseType<AffiliateAdminDashboard>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Dashboard(int days = 30) => Json(await _service.GetDashboard(days));
}

/// <summary>Affiliates not deleted ({ id, name, status }) for pickers, also used by the customer form (referring affiliate).</summary>
[Area("Orders")]
[RequirePermission(Permissions.AffiliatesView, Permissions.CustomersView)]
[Route("api/affiliates/options")]
public class AffiliateOptionsApiController(IAffiliateAdminService service) : Controller
{
    private readonly IAffiliateAdminService _service = service;

    /// <summary>Affiliates for pickers.</summary>
    [HttpGet]
    [ProducesResponseType<System.Collections.Generic.IList<AffiliateOption>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Options() => Json(await _service.GetOptions());
}
