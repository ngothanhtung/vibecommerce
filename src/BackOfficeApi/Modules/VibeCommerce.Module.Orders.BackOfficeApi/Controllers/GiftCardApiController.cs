using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Infrastructure.Web.SmartTable;
using VibeCommerce.Module.Orders.BackOffice.Services;
using VibeCommerce.Module.Orders.BackOffice.ViewModels;
using VibeCommerce.Module.Pricing.Services;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.BackOffice.Security;

namespace VibeCommerce.Module.Orders.BackOfficeApi.Controllers;

/// <summary>Sales &gt; Gift cards.</summary>
[Area("Orders")]
[RequirePermission(Permissions.GiftCardsView)]
[Route("api/gift-cards")]
public class GiftCardApiController(IGiftCardAdminService service) : Controller
{
    private readonly IGiftCardAdminService _service = service;

    public class GeneratedCode
    {
        public string Code { get; set; }
    }

    /// <summary>A page of gift cards, filtered and sorted.</summary>
    [HttpPost("grid")]
    [ProducesResponseType<SmartTableResult<GiftCardGridItem>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Grid([FromBody] SmartTableParam param) => Json(await _service.GetGrid(param));

    /// <summary>Gets a gift card with its usages.</summary>
    [HttpGet("{id:long}")]
    [ProducesResponseType<GiftCardDetail>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(long id) => this.ToActionResult(await _service.Get(id), model => Json(model));

    /// <summary>Creates a gift card.</summary>
    [RequirePermission(Permissions.GiftCardsManage)]
    [HttpPost]
    [ProducesResponseType<CreatedId>(StatusCodes.Status201Created)]
    public async Task<IActionResult> Post([FromBody] GiftCardForm model) =>
        this.ToActionResult(await _service.Create(model), id => CreatedAtAction(nameof(Get), new { id }, new { id }));

    /// <summary>Updates a gift card.</summary>
    [RequirePermission(Permissions.GiftCardsManage)]
    [HttpPut("{id:long}")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> Put(long id, [FromBody] GiftCardForm model) => this.ToActionResult(await _service.Update(id, model), Accepted);

    /// <summary>Deletes a gift card.</summary>
    [RequirePermission(Permissions.GiftCardsManage)]
    [HttpDelete("{id:long}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Delete(long id) => this.ToActionResult(await _service.Delete(id), NoContent);

    /// <summary>A new unique code for the form.</summary>
    [RequirePermission(Permissions.GiftCardsManage)]
    [HttpPost("generate-code")]
    [ProducesResponseType<GeneratedCode>(StatusCodes.Status200OK)]
    public async Task<IActionResult> GenerateCode() => Json(new GeneratedCode { Code = await _service.GenerateCode() });

    /// <summary>Emails the recipient the code.</summary>
    [RequirePermission(Permissions.GiftCardsManage)]
    [HttpPost("{id:long}/notify")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> Notify(long id) => this.ToActionResult(await _service.Notify(id), Accepted);

    /// <summary>Gets the gift card settings.</summary>
    [HttpGet("settings")]
    [ProducesResponseType<GiftCardSettings>(StatusCodes.Status200OK)]
    public IActionResult GetSettings() => Json(_service.GetSettings());

    /// <summary>Saves the gift card settings.</summary>
    [RequirePermission(Permissions.GiftCardsManage)]
    [HttpPut("settings")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> PutSettings([FromBody] GiftCardSettings settings) => this.ToActionResult(await _service.SaveSettings(settings), Accepted);
}
