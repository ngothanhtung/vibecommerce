using System.Collections.Generic;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Infrastructure.Web.SmartTable;
using VibeCommerce.Module.Core.BackOffice.Security;
using VibeCommerce.Module.Core.BackOffice.Services;
using VibeCommerce.Module.Core.BackOffice.ViewModels;

namespace VibeCommerce.Module.Core.BackOfficeApi.Controllers;

/// <summary>Webhooks: other software told about events of the store, and what was sent to it.</summary>
[Area("Core")]
[RequirePermission(Permissions.IntegrationsManage)]
[NoApiKeys]
[Route("api/webhooks")]
public class WebhookApiController(IWebhookAdminService webhookService) : Controller
{
    private readonly IWebhookAdminService _webhookService = webhookService;

    /// <summary>Lists the webhooks.</summary>
    [HttpGet]
    [ProducesResponseType<IList<WebhookItem>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get() => Json(await _webhookService.GetList());

    /// <summary>Names of the events a webhook can ask for.</summary>
    [HttpGet("events")]
    [ProducesResponseType<IReadOnlyList<string>>(StatusCodes.Status200OK)]
    public IActionResult Events() => Json(_webhookService.GetEvents());

    /// <summary>Gets a webhook, without its signing secret.</summary>
    [HttpGet("{id:long}")]
    [ProducesResponseType<WebhookItem>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(long id) => await _webhookService.Get(id) is { } webhook ? Json(webhook) : NotFound();

    /// <summary>Creates a webhook. The answer holds the signing secret, which cannot be read again.</summary>
    [HttpPost]
    [ProducesResponseType<WebhookSecret>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Post([FromBody] WebhookForm model) =>
        ModelState.IsValid ? this.ToActionResult(await _webhookService.Create(model), Json) : BadRequest(ModelState);

    /// <summary>Updates a webhook.</summary>
    [HttpPut("{id:long}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Put(long id, [FromBody] WebhookForm model) =>
        ModelState.IsValid ? this.ToActionResult(await _webhookService.Update(id, model), NoContent) : BadRequest(ModelState);

    /// <summary>Deletes a webhook and the record of what was sent to it.</summary>
    [HttpDelete("{id:long}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Delete(long id) => this.ToActionResult(await _webhookService.Delete(id), NoContent);

    /// <summary>Replaces the signing secret. The old one is not used any more.</summary>
    [HttpPost("{id:long}/secret")]
    [ProducesResponseType<WebhookSecret>(StatusCodes.Status200OK)]
    public async Task<IActionResult> RenewSecret(long id) => this.ToActionResult(await _webhookService.RenewSecret(id), Json);

    /// <summary>Sends a ping event now and answers how it went.</summary>
    [HttpPost("{id:long}/test")]
    [ProducesResponseType<WebhookDeliveryItem>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Test(long id) => this.ToActionResult(await _webhookService.Test(id), Json);

    /// <summary>Lists what was sent to a webhook in the last 30 days.</summary>
    [HttpPost("{id:long}/deliveries/grid")]
    [ProducesResponseType<SmartTableResult<WebhookDeliveryItem>>(StatusCodes.Status200OK)]
    public IActionResult Deliveries(long id, [FromBody] SmartTableParam param) => Json(_webhookService.GetDeliveries(id, param));

    /// <summary>Gets a delivery with the JSON that is sent.</summary>
    [HttpGet("{id:long}/deliveries/{deliveryId:long}")]
    [ProducesResponseType<WebhookDeliveryDetail>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Delivery(long id, long deliveryId) =>
        await _webhookService.GetDelivery(id, deliveryId) is { } delivery ? Json(delivery) : NotFound();

    /// <summary>Sends a delivery again now.</summary>
    [HttpPost("{id:long}/deliveries/{deliveryId:long}/resend")]
    [ProducesResponseType<WebhookDeliveryItem>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Resend(long id, long deliveryId) => this.ToActionResult(await _webhookService.Resend(id, deliveryId), Json);
}
