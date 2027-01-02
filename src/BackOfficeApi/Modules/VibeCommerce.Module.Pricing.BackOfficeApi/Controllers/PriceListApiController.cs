using System.Collections.Generic;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Module.Core.BackOffice.Security;
using VibeCommerce.Module.Pricing.BackOffice.Services;
using VibeCommerce.Module.Pricing.BackOffice.ViewModels;

namespace VibeCommerce.Module.Pricing.BackOfficeApi.Controllers;

[Area("Pricing")]
[RequirePermission(Permissions.DiscountsView)]
[Route("api/price-lists")]
public class PriceListApiController(IPriceListAdminService priceLists) : Controller
{
    private readonly IPriceListAdminService _priceLists = priceLists;

    /// <summary>Lists the price lists, newest first.</summary>
    [HttpGet]
    [ProducesResponseType<IList<PriceListRow>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> List() => Json(await _priceLists.List());

    /// <summary>Gets a price list with its products and their prices.</summary>
    [HttpGet("{id:long}")]
    [ProducesResponseType<PriceListDetail>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(long id) => await _priceLists.Get(id) is { } detail ? Json(detail) : NotFound();

    /// <summary>Products with their variants and prices, to add to a price list (<c>?ids=1&amp;ids=2</c>).</summary>
    [HttpGet("products")]
    [ProducesResponseType<IList<PriceListProduct>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Products([FromQuery] long[] ids) => Json(await _priceLists.GetProducts(ids ?? []));

    /// <summary>Lists the price lists that price a product or one of its variants.</summary>
    [HttpGet("by-product/{productId:long}")]
    [ProducesResponseType<IList<ProductPriceListRow>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> ByProduct(long productId) => Json(await _priceLists.ListForProduct(productId));

    /// <summary>Creates a price list.</summary>
    [RequirePermission(Permissions.DiscountsManage)]
    [HttpPost]
    [ProducesResponseType<CreatedId>(StatusCodes.Status201Created)]
    public async Task<IActionResult> Post([FromBody] PriceListForm form) =>
        !ModelState.IsValid ? BadRequest(ModelState) : this.ToActionResult(await _priceLists.Create(form), id => CreatedAtAction(nameof(Get), new { id }, new CreatedId(id)));

    /// <summary>Updates a price list and replaces its prices.</summary>
    [RequirePermission(Permissions.DiscountsManage)]
    [HttpPut("{id:long}")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> Put(long id, [FromBody] PriceListForm form) =>
        !ModelState.IsValid ? BadRequest(ModelState) : this.ToActionResult(await _priceLists.Update(id, form), Accepted);

    /// <summary>Deletes a price list; its products go back to their other prices.</summary>
    [RequirePermission(Permissions.DiscountsManage)]
    [HttpDelete("{id:long}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Delete(long id) => this.ToActionResult(await _priceLists.Delete(id), NoContent);
}
