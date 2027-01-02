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

[Area("Orders")]
[RequirePermission(Permissions.OrdersView)]
[Route("api/orders")]
public class OrderApiController(IOrderAdminService orderService) : Controller
{
    private readonly IOrderAdminService _orderService = orderService;

    /// <summary>The newest orders with a status.</summary>
    [HttpGet]
    [ProducesResponseType<System.Collections.Generic.IList<RecentOrder>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(int status, int numRecords) => Json(await _orderService.GetRecent(status, numRecords));

    /// <summary>A page of orders, filtered and sorted.</summary>
    [HttpPost("grid")]
    [ProducesResponseType<SmartTableResult<OrderGridItem>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> List([FromBody] SmartTableParam param) => Json(await _orderService.GetGrid(param));

    /// <summary>Payment methods that appear on orders (options of the "Thanh toán" filter).</summary>
    [HttpGet("payment-methods")]
    [ProducesResponseType<System.Collections.Generic.IList<string>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> PaymentMethods() => Ok(await _orderService.GetPaymentMethods());

    /// <summary>Gets an order with its lines, payments and shipments.</summary>
    [HttpGet("{id}")]
    [ProducesResponseType<ViewModels.OrderDetailVm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(long id) => this.ToActionResult(await _orderService.Get(id), model => Json(model));

    /// <summary>Stock held / taken out for the order (warehouses, shortages) and its stock ledger rows.</summary>
    [HttpGet("{id}/stock")]
    [ProducesResponseType<Services.OrderStockInfo>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Stock(long id) => this.ToActionResult(await _orderService.GetStock(id), model => Json(model));

    /// <summary>Changes the status of an order.</summary>
    [RequirePermission(Permissions.OrdersManage)]
    [HttpPost("change-order-status/{id}")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> ChangeStatus(long id, [FromBody] OrderStatusForm model) =>
        this.ToActionResult(await _orderService.ChangeStatus(id, model), Accepted);

    /// <summary>Delivery and billing addresses of an order, for editing.</summary>
    [HttpGet("{id}/addresses")]
    [ProducesResponseType<OrderAddresses>(StatusCodes.Status200OK)]
    public async Task<IActionResult> GetAddresses(long id) => this.ToActionResult(await _orderService.GetAddresses(id), model => Json(model));

    /// <summary>Changes the addresses of an order that has not been shipped.</summary>
    /// <remarks>The shipping fee and tax are not calculated again.</remarks>
    [RequirePermission(Permissions.OrdersManage)]
    [HttpPut("{id}/addresses")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> UpdateAddresses(long id, [FromBody] OrderAddressesForm model) =>
        ModelState.IsValid ? this.ToActionResult(await _orderService.UpdateAddresses(id, model), Accepted) : BadRequest(ModelState);

    /// <summary>Order statuses, for pickers.</summary>
    [HttpGet("order-status")]
    [ProducesResponseType<System.Collections.Generic.IList<OrderStatusOption>>(StatusCodes.Status200OK)]
    public IActionResult GetOrderStatus() => Json(_orderService.GetStatuses());

    /// <summary>The filtered orders as a CSV file.</summary>
    [HttpPost("export")]
    [ProducesResponseType<FileContentResult>(StatusCodes.Status200OK, "text/csv")]
    public async Task<IActionResult> Export([FromBody] SmartTableParam param) =>
        File(await _orderService.ExportOrders(param), "text/csv", "orders-export.csv");

    /// <summary>The lines of the filtered orders as a CSV file.</summary>
    [HttpPost("lines-export")]
    [ProducesResponseType<FileContentResult>(StatusCodes.Status200OK, "text/csv")]
    public async Task<IActionResult> OrderLinesExport([FromBody] SmartTableParam param) =>
        File(await _orderService.ExportOrderLines(param), "text/csv", "order-lines-export.csv");
}
