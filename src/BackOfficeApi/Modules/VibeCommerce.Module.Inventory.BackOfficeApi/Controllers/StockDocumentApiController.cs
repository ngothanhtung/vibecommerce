using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Infrastructure.Web.SmartTable;
using VibeCommerce.Module.Core.BackOffice.Security;
using VibeCommerce.Module.Inventory.BackOffice.Services;
using VibeCommerce.Module.Inventory.BackOffice.ViewModels;
using VibeCommerce.Module.Inventory.Models;

namespace VibeCommerce.Module.Inventory.BackOfficeApi.Controllers;

/// <summary>Goods receipts (type 1), issues (2) and transfers (3).</summary>
[Area("Inventory")]
[RequirePermission(Permissions.InventoryView)]
[Route("api/stock-documents")]
public class StockDocumentApiController(IStockDocumentAdminService documents) : Controller
{
    private readonly IStockDocumentAdminService _documents = documents;

    /// <summary>A page of stock documents (receipts, issues, transfers), filtered and sorted.</summary>
    [HttpPost("grid")]
    [ProducesResponseType<SmartTableResult<StockDocumentListItem>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Grid(StockDocumentType type, [FromBody] SmartTableParam param) => Ok(await _documents.GetGrid(type, param));

    /// <summary>Gets a stock document with its lines.</summary>
    [HttpGet("{id:long}")]
    [ProducesResponseType<StockDocumentDetail>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(long id) => this.ToActionResult(await _documents.Get(id), document => Ok(document));

    /// <summary>The document as a printable PDF.</summary>
    [HttpGet("{id:long}/pdf")]
    [ProducesResponseType<FileContentResult>(StatusCodes.Status200OK, "application/pdf")]
    public async Task<IActionResult> Pdf(long id, CancellationToken cancellationToken) =>
        this.ToActionResult(await _documents.Print(id, cancellationToken), pdf => File(pdf, "application/pdf", $"stock-document-{id}.pdf"));

    /// <summary>Creates a stock document.</summary>
    [RequirePermission(Permissions.InventoryManage)]
    [HttpPost]
    [ProducesResponseType<CreatedId>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Post([FromBody] StockDocumentForm form) =>
        this.ToActionResult(await _documents.Create(form), id => Ok(new { id }));

    /// <summary>Updates a draft.</summary>
    [RequirePermission(Permissions.InventoryManage)]
    [HttpPut("{id:long}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Put(long id, [FromBody] StockDocumentForm form) => this.ToActionResult(await _documents.Update(id, form), NoContent);

    /// <summary>Deletes a draft.</summary>
    [RequirePermission(Permissions.InventoryManage)]
    [HttpDelete("{id:long}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Delete(long id) => this.ToActionResult(await _documents.Delete(id), NoContent);

    /// <summary>Sends a draft for approval.</summary>
    [RequirePermission(Permissions.InventoryManage)]
    [HttpPost("{id:long}/submit")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Submit(long id) => this.ToActionResult(await _documents.Submit(id), NoContent);

    /// <summary>Posts the document to the stock ledger (transfers: out of the source warehouse).</summary>
    [RequirePermission(Permissions.InventoryApprove)]
    [HttpPost("{id:long}/approve")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Approve(long id) => this.ToActionResult(await _documents.Approve(id), NoContent);

    /// <summary>Receives a transfer into the destination warehouse.</summary>
    [RequirePermission(Permissions.InventoryManage)]
    [HttpPost("{id:long}/receive")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Receive(long id) => this.ToActionResult(await _documents.Receive(id), NoContent);

    /// <summary>Cancels a document; posted ones (inventory.approve) are reversed in the ledger.</summary>
    [RequirePermission(Permissions.InventoryManage)]
    [HttpPost("{id:long}/cancel")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Cancel(long id, [FromBody] CancelForm form) => this.ToActionResult(await _documents.Cancel(id, form), NoContent);
}

/// <summary>Physical counts.</summary>
[Area("Inventory")]
[RequirePermission(Permissions.InventoryView)]
[Route("api/stock-counts")]
public class StockCountApiController(IStockCountAdminService counts) : Controller
{
    private readonly IStockCountAdminService _counts = counts;

    /// <summary>A page of stock counts, filtered and sorted.</summary>
    [HttpPost("grid")]
    [ProducesResponseType<SmartTableResult<StockCountListItem>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Grid([FromBody] SmartTableParam param) => Ok(await _counts.GetGrid(param));

    /// <summary>Gets a stock count with its lines.</summary>
    [HttpGet("{id:long}")]
    [ProducesResponseType<StockCountDetail>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(long id) => this.ToActionResult(await _counts.Get(id), count => Ok(count));

    /// <summary>Starts a count: takes a snapshot of the stock on hand of a warehouse.</summary>
    [RequirePermission(Permissions.InventoryManage)]
    [HttpPost]
    [ProducesResponseType<CreatedId>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Post([FromBody] StockCountCreateForm form) =>
        this.ToActionResult(await _counts.Create(form), id => Ok(new { id }));

    /// <summary>Saves the counted quantities.</summary>
    [RequirePermission(Permissions.InventoryManage)]
    [HttpPut("{id:long}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Put(long id, [FromBody] StockCountSaveForm form) => this.ToActionResult(await _counts.Save(id, form), NoContent);

    /// <summary>Approves a count: posts the differences as adjustments.</summary>
    [RequirePermission(Permissions.InventoryApprove)]
    [HttpPost("{id:long}/approve")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Approve(long id) => this.ToActionResult(await _counts.Approve(id), NoContent);

    /// <summary>Cancels an open count; the stock does not change.</summary>
    [RequirePermission(Permissions.InventoryManage)]
    [HttpPost("{id:long}/cancel")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Cancel(long id) => this.ToActionResult(await _counts.Cancel(id), NoContent);
}
