using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using VibeCommerce.Infrastructure;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Infrastructure.Events;
using VibeCommerce.Infrastructure.Helpers;
using VibeCommerce.Infrastructure.Json;
using VibeCommerce.Infrastructure.Templates;
using VibeCommerce.Infrastructure.Web.SmartTable;
using VibeCommerce.Module.Checkouts.Models;
using VibeCommerce.Module.Checkouts.Services;
using VibeCommerce.Module.Checkouts.ViewModels;
using VibeCommerce.Module.Core.BackOffice.Security;
using VibeCommerce.Module.Core.BackOffice.Services;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Core.Services;
using VibeCommerce.Module.Orders.BackOffice.ViewModels;
using VibeCommerce.Module.Orders.Events;
using VibeCommerce.Module.Orders.Models;
using VibeCommerce.Module.Orders.Services;
using VibeCommerce.Module.Orders.Templates;
using VibeCommerce.Module.Orders.ViewModels;
using VibeCommerce.Module.Payments.Models;
using VibeCommerce.Module.Pricing.Services;
using VibeCommerce.Module.Shipments.Models;

namespace VibeCommerce.Module.Orders.BackOffice.Services;

/// <summary>Orders of the back office: lists, detail, status changes, CSV exports. Vendors only see their own orders.</summary>
public interface IOrderAdminService
{
    /// <summary>The latest orders (optionally with a status), 1–100, default 5.</summary>
    Task<IList<RecentOrder>> GetRecent(int status, int count);

    Task<SmartTableResult<OrderGridItem>> GetGrid(SmartTableParam param);

    /// <summary>Payment methods that appear on orders (options of the "Thanh toán" filter).</summary>
    Task<IList<string>> GetPaymentMethods();

    Task<Result<OrderDetailVm>> Get(long id);

    /// <summary>What a customer bought so far: number of orders, money spent, first and last order.</summary>
    Task<CustomerOrderSummary> GetCustomerSummary(long customerId);

    /// <summary>Changes the status and publishes <see cref="OrderChanged"/> (order history, emails, stock…).</summary>
    Task<Result> ChangeStatus(long id, OrderStatusForm model);

    /// <summary>The delivery and billing addresses for editing.</summary>
    Task<Result<OrderAddresses>> GetAddresses(long id);

    /// <summary>
    /// Changes the addresses while nothing is on its way yet and notes it in the order history. Shipping fee and tax stay
    /// what the customer agreed to pay.
    /// </summary>
    Task<Result> UpdateAddresses(long id, OrderAddressesForm model);

    IList<OrderStatusOption> GetStatuses();

    Task<IList<OrderHistoryItem>> GetHistory(long orderId);

    /// <summary>The orders matching the grid filter as CSV (UTF-8 with a BOM for Excel).</summary>
    Task<byte[]> ExportOrders(SmartTableParam param);

    /// <summary>The order lines of the orders matching the grid filter as CSV.</summary>
    Task<byte[]> ExportOrderLines(SmartTableParam param);

    /// <summary>The invoice of an order as a PDF.</summary>
    Task<Result<byte[]>> RenderInvoice(long id, CancellationToken cancellationToken);

    /// <summary>The invoices of several orders (comma-separated ids, at most 50) in one PDF, in the order given.</summary>
    Task<Result<byte[]>> RenderInvoices(string ids, CancellationToken cancellationToken);

    /// <summary>Stock held / taken out for the order and its stock ledger rows.</summary>
    Task<Result<OrderStockInfo>> GetStock(long id);
}

public class OrderAdminService(
    IRepository<Order> orderRepository,
    IRepository<OrderItem> orderItemRepository,
    IRepository<OrderHistory> orderHistoryRepository,
    IRepository<Payment> paymentRepository,
    IRepository<PaymentRefund> refundRepository,
    IRepository<ShipmentItem> shipmentItemRepository,
    ILocationValidator locations,
    IBackOfficeContext backOffice,
    IDomainEventPublisher events,
    ICurrencyService currencyService,
    IMediaService mediaService,
    ITemplateRenderer templateRenderer,
    IPdfConverter pdfConverter,
    IRewardPointsService rewardPointsService,
    IGiftCardService giftCardService,
    IRepository<AffiliateCommission> commissionRepository,
    IOrderStockService orderStock) : IOrderAdminService
{
    private readonly IOrderStockService _orderStock = orderStock;
    private readonly IRepository<AffiliateCommission> _commissionRepository = commissionRepository;
    private readonly IRepository<Order> _orderRepository = orderRepository;
    private readonly IRepository<OrderItem> _orderItemRepository = orderItemRepository;
    private readonly IRepository<OrderHistory> _orderHistoryRepository = orderHistoryRepository;
    private readonly IRepository<Payment> _paymentRepository = paymentRepository;
    private readonly IRepository<PaymentRefund> _refundRepository = refundRepository;
    private readonly IRepository<ShipmentItem> _shipmentItemRepository = shipmentItemRepository;
    private readonly ILocationValidator _locations = locations;
    private readonly IBackOfficeContext _backOffice = backOffice;
    private readonly IDomainEventPublisher _events = events;
    private readonly ICurrencyService _currencyService = currencyService;
    private readonly IMediaService _mediaService = mediaService;
    private readonly ITemplateRenderer _templateRenderer = templateRenderer;
    private readonly IPdfConverter _pdfConverter = pdfConverter;
    private readonly IRewardPointsService _rewardPointsService = rewardPointsService;
    private readonly IGiftCardService _giftCardService = giftCardService;

    public async Task<IList<RecentOrder>> GetRecent(int status, int count)
    {
        if (count <= 0 || count > 100)
        {
            count = 5;
        }

        var query = await VisibleOrders();
        var orderStatus = (OrderStatus)status;
        if (orderStatus != 0)
        {
            query = query.Where(x => x.OrderStatus == orderStatus);
        }

        var orders = await query.OrderByDescending(x => x.CreatedOn)
            .Take(count)
            .Select(x => new { x.Id, CustomerName = x.Customer.FullName, x.OrderTotal, x.OrderStatus, x.CreatedOn })
            .ToListAsync();
        return [.. orders.Select(x => new RecentOrder(x.Id, x.CustomerName, x.OrderTotal, _currencyService.FormatCurrency(x.OrderTotal), x.OrderStatus.ToString(), x.CreatedOn))];
    }

    public async Task<SmartTableResult<OrderGridItem>> GetGrid(SmartTableParam param)
    {
        var query = ApplyFilter(await VisibleOrders(), param.ReadFilter<OrderGridFilter>());

        // Paid amount and shipped quantity are subqueries of the same SQL statement (Medusa-style
        // payment / fulfillment columns without one query per row).
        var payments = _paymentRepository.Query();
        var refunds = _refundRepository.Query();
        var shipmentItems = _shipmentItemRepository.Query()
            .Where(s => s.Shipment.Status != ShipmentStatus.Cancelled && s.Shipment.Status != ShipmentStatus.Returned);
        var result = query.ToSmartTableResult(
            param,
            order => new OrderGridItem
            {
                Id = order.Id,
                CustomerName = order.Customer.FullName,
                CustomerEmail = order.Customer.Email,
                OrderTotal = order.OrderTotal,
                OrderStatus = order.OrderStatus.ToString(),
                PaymentMethod = order.PaymentMethod,
                PaidAmount = payments.Where(p => p.OrderId == order.Id && p.Status == PaymentStatus.Succeeded).Sum(p => (decimal?)p.Amount) ?? 0,
                RefundedAmount = refunds.Where(r => r.OrderId == order.Id && r.Status == RefundStatus.Succeeded).Sum(r => (decimal?)r.Amount) ?? 0,
                OrderedQuantity = order.OrderItems.Sum(i => i.Quantity),
                ShippedQuantity = shipmentItems.Where(s => s.Shipment.OrderId == order.Id).Sum(s => (int?)s.Quantity) ?? 0,
                ShipTo = order.ShippingAddress.StateOrProvince.Name,
                IsPos = order.SalesChannel == SalesChannel.Pos,
                CreatedOn = order.CreatedOn
            });

        result.Items = [.. result.Items.Select(x => x with { OrderTotalString = _currencyService.FormatCurrency(x.OrderTotal) })];
        return result;
    }

    public async Task<IList<string>> GetPaymentMethods() =>
        await _orderRepository.Query()
            .Where(x => x.PaymentMethod != null && x.PaymentMethod != "")
            .Select(x => x.PaymentMethod)
            .Distinct()
            .OrderBy(x => x)
            .ToListAsync();

    public async Task<CustomerOrderSummary> GetCustomerSummary(long customerId)
    {
        var orders = _orderRepository.Query().Where(x => x.CustomerId == customerId && x.ParentId == null);
        var sold = orders.Where(x => x.OrderStatus != OrderStatus.Canceled && x.OrderStatus != OrderStatus.Refunded && x.OrderStatus != OrderStatus.PaymentFailed);
        var total = await sold.SumAsync(x => (decimal?)x.OrderTotal) ?? 0;
        var refunded = await _refundRepository.Query()
            .Where(x => x.Status == RefundStatus.Succeeded && sold.Any(o => o.Id == x.OrderId))
            .SumAsync(x => (decimal?)x.Amount) ?? 0;
        var count = await sold.CountAsync();
        var spent = Math.Max(0, total - refunded);
        return new CustomerOrderSummary(
            await orders.CountAsync(),
            count,
            spent,
            count == 0 ? 0 : Math.Round(spent / count, 2),
            await orders.MinAsync(x => (DateTimeOffset?)x.CreatedOn),
            await orders.MaxAsync(x => (DateTimeOffset?)x.CreatedOn));
    }

    public async Task<Result<OrderDetailVm>> Get(long id)
    {
        var order = await _orderRepository.Query()
            .Include(x => x.ShippingAddress).ThenInclude(x => x.District)
            .Include(x => x.ShippingAddress).ThenInclude(x => x.StateOrProvince)
            .Include(x => x.ShippingAddress).ThenInclude(x => x.Country)
            .Include(x => x.BillingAddress).ThenInclude(x => x.District)
            .Include(x => x.BillingAddress).ThenInclude(x => x.StateOrProvince)
            .Include(x => x.BillingAddress).ThenInclude(x => x.Country)
            .Include(x => x.OrderItems).ThenInclude(x => x.Product).ThenInclude(x => x.ThumbnailImage)
            .Include(x => x.OrderItems).ThenInclude(x => x.Product).ThenInclude(x => x.OptionCombinations).ThenInclude(x => x.Option)
            .Include(x => x.Customer)
            .Include(x => x.Affiliate).ThenInclude(x => x.Address)
            .FirstOrDefaultAsync(x => x.Id == id);

        var access = await CheckAccess(order);
        if (!access.Success)
        {
            return Result.Fail<OrderDetailVm>(access.Error);
        }

        // The affiliate commission is shown to staff who may see affiliates.
        var commission = await _backOffice.Can(Permissions.AffiliatesView)
            ? await _commissionRepository.Query().Where(x => x.OrderId == order.Id).Select(x => new { x.Amount, x.Status }).FirstOrDefaultAsync()
            : null;
        var model = new OrderDetailVm(_currencyService)
        {
            Id = order.Id,
            AffiliateCommissionAmount = commission?.Amount,
            AffiliateCommissionStatus = commission == null ? null : (int)commission.Status,
            IsMasterOrder = order.IsMasterOrder,
            IsPos = order.SalesChannel == SalesChannel.Pos,
            CreatedOn = order.CreatedOn,
            OrderStatus = (int)order.OrderStatus,
            OrderStatusString = order.OrderStatus.ToString(),
            CustomerId = order.CustomerId,
            CustomerName = order.Customer.FullName,
            CustomerEmail = order.Customer.Email,
            CustomerPhone = order.Customer.PhoneNumber,
            AffiliateId = order.AffiliateId,
            AffiliateName = order.Affiliate?.Address?.ContactName,
            CouponCode = order.CouponCode,
            ShippingMethod = order.ShippingMethod,
            PaymentMethod = order.PaymentMethod,
            PaymentFeeAmount = order.PaymentFeeAmount,
            ServiceChargeAmount = order.ServiceChargeAmount,
            Subtotal = order.SubTotal,
            DiscountAmount = order.DiscountAmount,
            SubTotalWithDiscount = order.SubTotalWithDiscount,
            TaxAmount = order.TaxAmount,
            ShippingAmount = order.ShippingFeeAmount,
            OrderTotal = order.OrderTotal,
            ViewedCurrencyCode = order.ViewedCurrencyCode,
            ViewedCurrencyRate = order.ViewedCurrencyRate,
            OrderNote = order.OrderNote,
            ShippingAddress = ToAddressVm(order.ShippingAddress),
            BillingAddress = ToAddressVm(order.BillingAddress),
            OrderItems = [.. order.OrderItems.Select(x => new OrderItemVm(_currencyService)
            {
                Id = x.Id,
                ProductId = x.Product.Id,
                ProductName = x.Product.Name,
                ProductImage = _mediaService.GetThumbnailUrl(x.Product.ThumbnailImage),
                ProductPrice = x.ProductPrice,
                Quantity = x.Quantity,
                DiscountAmount = x.DiscountAmount,
                TaxAmount = x.TaxAmount,
                TaxPercent = x.TaxPercent,
                GiftCard = GiftCardInfo.Parse(x.GiftCardInfo),
                VariationOptions = OrderItemVm.GetVariationOption(x.Product)
            })]
        };

        model.GiftCardAmount = order.GiftCardAmount;
        model.UsedGiftCards = [.. (await _giftCardService.ForOrder(order.Id))
            .Select(x => new OrderGiftCardUsageVm(x.GiftCardId, x.Code, x.UsedAmount, _currencyService.FormatCurrency(x.UsedAmount), x.Returned))];
        model.PurchasedGiftCards = [.. (await _giftCardService.PurchasedWithOrder(order.Id))
            .Select(x => new OrderPurchasedGiftCardVm(x.Id, x.Type, x.Code, x.Amount, _currencyService.FormatCurrency(x.Amount), x.RemainingAmount,
                x.IsActivated, x.RecipientName, x.RecipientEmail, x.IsRecipientNotified))];

        var points = await _rewardPointsService.ForOrder(order.Id);
        model.RedeemedRewardPoints = order.RedeemedRewardPoints;
        model.RedeemedRewardPointsAmount = order.RedeemedRewardPointsAmount;
        model.EarnedRewardPoints = points.Earned;
        model.EarnedRewardPointsActivatedOn = points.EarnedActivatedOn > DateTimeOffset.UtcNow ? points.EarnedActivatedOn : null;
        model.EarnedRewardPointsReversed = points.EarnedReversed;
        model.RedeemedRewardPointsReturned = points.RedeemedReturned;

        if (order.IsMasterOrder)
        {
            model.SubOrderIds = [.. await _orderRepository.Query().Where(x => x.ParentId == order.Id).Select(x => x.Id).ToListAsync()];
        }

        await _events.Publish(new OrderDetailGot { OrderDetailVm = model });
        return Result.Ok(model);
    }

    public async Task<Result> ChangeStatus(long id, OrderStatusForm model)
    {
        var order = await _orderRepository.Query().FirstOrDefaultAsync(x => x.Id == id);
        var access = await CheckAccess(order);
        if (!access.Success)
        {
            return access;
        }

        if (!Enum.IsDefined(typeof(OrderStatus), model.StatusId))
        {
            return Result.Fail("unsupported order status");
        }

        // One transaction with everything that follows the status (history, stock, points, emails): all of it or none.
        using var transaction = _orderRepository.BeginTransaction();
        var oldStatus = order.OrderStatus;
        order.OrderStatus = (OrderStatus)model.StatusId;
        await _orderRepository.SaveChangesAsync();

        await _events.Publish(new OrderChanged
        {
            OrderId = order.Id,
            OldStatus = oldStatus,
            NewStatus = order.OrderStatus,
            Order = order,
            UserId = (await _backOffice.GetUser()).Id,
            Note = model.Note
        });
        transaction.Commit();
        return Result.Ok();
    }

    public async Task<Result<OrderAddresses>> GetAddresses(long id)
    {
        var order = await WithAddresses().AsNoTracking().FirstOrDefaultAsync(x => x.Id == id);
        return order == null
            ? Result.Fail<OrderAddresses>(ResultErrors.NotFound)
            : Result.Ok(new OrderAddresses(ToForm(order.ShippingAddress), SameAddress(order) ? null : ToForm(order.BillingAddress), await AddressProblem(order)));
    }

    public async Task<Result> UpdateAddresses(long id, OrderAddressesForm model)
    {
        var order = await WithAddresses().FirstOrDefaultAsync(x => x.Id == id);
        if (order == null)
        {
            return Result.Fail(ResultErrors.NotFound);
        }

        if (await AddressProblem(order) is { } problem)
        {
            return Result.Fail(problem);
        }

        foreach (var (form, shipping) in new[] { (model.Shipping, true), (model.Billing, false) })
        {
            if (form != null && await _locations.Check(form.CountryId, form.StateOrProvinceId, form.DistrictId, shipping) is { } error)
            {
                return Result.Fail(AddressError(error));
            }
        }

        // Older orders may use one row for both addresses; it must not be changed twice with different texts.
        if (model.Billing != null && order.BillingAddressId == order.ShippingAddressId)
        {
            return Result.Fail("This order uses one address for both delivery and billing.");
        }

        var before = AddressText(order.ShippingAddress);
        Apply(model.Shipping, order.ShippingAddress);
        if (order.BillingAddressId != order.ShippingAddressId)
        {
            Apply(model.Billing ?? model.Shipping, order.BillingAddress);
        }

        var now = DateTimeOffset.UtcNow;
        var userId = (await _backOffice.GetUser()).Id;
        order.LatestUpdatedOn = now;
        order.LatestUpdatedById = userId;
        // The status stays: no OrderChanged, or stock, points and emails would react to a change that did not happen.
        _orderHistoryRepository.Add(new OrderHistory
        {
            OrderId = order.Id,
            OldStatus = order.OrderStatus,
            NewStatus = order.OrderStatus,
            CreatedById = userId,
            CreatedOn = now,
            Note = HistoryNote(before, AddressText(order.ShippingAddress))
        });
        await _orderHistoryRepository.SaveChangesAsync();
        return Result.Ok();
    }

    private IQueryable<Order> WithAddresses() => _orderRepository.Query().Include(x => x.ShippingAddress).Include(x => x.BillingAddress);

    private async Task<string> AddressProblem(Order order)
    {
        if (order.SalesChannel == SalesChannel.Pos)
        {
            return "An order sold at the counter has no delivery address to edit.";
        }

        if (order.OrderStatus is OrderStatus.Shipping or OrderStatus.Shipped or OrderStatus.Complete or OrderStatus.Canceled or OrderStatus.Refunded or OrderStatus.Closed)
        {
            return "The order has shipped or is finished, so its address cannot change.";
        }

        // The sellers' parts of an order share its addresses: a parcel of any of them counts.
        var mainId = order.ParentId ?? order.Id;
        return await _shipmentItemRepository.Query().AnyAsync(x => (x.Shipment.OrderId == mainId || x.Shipment.Order.ParentId == mainId)
                && x.Shipment.Status != ShipmentStatus.Cancelled && x.Shipment.Status != ShipmentStatus.Returned)
            ? "The order already has a shipment. Cancel it before editing the address."
            : null;
    }

    private static string AddressError(string code) => code switch
    {
        LocationErrors.CountryNotShippable => "The store does not ship to this country.",
        LocationErrors.CountryNotFound => "Choose a country.",
        LocationErrors.StateNotInCountry => "Choose a state / province of the selected country.",
        LocationErrors.DistrictNotInState => "Choose a district / ward of the selected state / province.",
        _ => code
    };

    private static OrderAddressForm ToForm(OrderAddress address) => new()
    {
        ContactName = address.ContactName,
        Phone = address.Phone,
        AddressLine1 = address.AddressLine1,
        AddressLine2 = address.AddressLine2,
        City = address.City,
        ZipCode = address.ZipCode,
        DistrictId = address.DistrictId,
        StateOrProvinceId = address.StateOrProvinceId,
        CountryId = address.CountryId
    };

    private static void Apply(OrderAddressForm form, OrderAddress address)
    {
        address.ContactName = form.ContactName.Trim();
        address.Phone = form.Phone?.Trim();
        address.AddressLine1 = form.AddressLine1.Trim();
        address.AddressLine2 = form.AddressLine2?.Trim();
        address.City = form.City?.Trim();
        address.ZipCode = form.ZipCode?.Trim();
        address.DistrictId = form.DistrictId;
        address.StateOrProvinceId = form.StateOrProvinceId;
        address.CountryId = form.CountryId;
    }

    private static bool SameAddress(Order order)
    {
        static object Key(OrderAddress a) => (a.ContactName, a.Phone, a.AddressLine1, a.AddressLine2, a.City, a.ZipCode, a.DistrictId, a.StateOrProvinceId, a.CountryId);
        return order.BillingAddressId == order.ShippingAddressId || Key(order.BillingAddress).Equals(Key(order.ShippingAddress));
    }

    private static string AddressText(OrderAddress address) =>
        string.Join(", ", new[] { address.ContactName, address.Phone, address.AddressLine1, address.AddressLine2, address.City }.Where(x => !string.IsNullOrWhiteSpace(x)));

    /// <summary>"old → new", cut to what the history column holds.</summary>
    private static string HistoryNote(string before, string after)
    {
        var note = $"{before} → {after}";
        return note.Length <= 1000 ? note : note[..999] + "…";
    }

    public IList<OrderStatusOption> GetStatuses() =>
        [.. EnumHelper.ToDictionary(typeof(OrderStatus)).Select(x => new OrderStatusOption(Convert.ToInt32(x.Key), x.Value))];

    public async Task<IList<OrderHistoryItem>> GetHistory(long orderId) =>
        await _orderHistoryRepository.Query()
            .Where(x => x.OrderId == orderId)
            .Select(x => new OrderHistoryItem(x.OldStatus.ToString(), x.NewStatus.ToString(), x.CreatedById, x.CreatedBy.FullName, x.Note, x.CreatedOn))
            .ToListAsync();

    public async Task<byte[]> ExportOrders(SmartTableParam param)
    {
        var query = ApplyFilter(await VisibleOrders(), param.ReadFilter<OrderGridFilter>());
        var orders = await query
            .Select(x => new OrderExportVm
            {
                Id = x.Id,
                OrderStatus = (int)x.OrderStatus,
                IsMasterOrder = x.IsMasterOrder,
                DiscountAmount = x.DiscountAmount,
                CreatedOn = x.CreatedOn,
                OrderStatusString = x.OrderStatus.GetDisplayName(),
                PaymentFeeAmount = x.PaymentFeeAmount,
                OrderTotal = x.OrderTotal,
                Subtotal = x.SubTotal,
                SubtotalWithDiscount = x.SubTotalWithDiscount,
                PaymentMethod = x.PaymentMethod,
                ShippingAmount = x.ShippingFeeAmount,
                ShippingMethod = x.ShippingMethod,
                TaxAmount = x.TaxAmount,
                CustomerId = x.CustomerId,
                CustomerName = x.Customer.FullName,
                CustomerEmail = x.Customer.Email,
                LatestUpdatedOn = x.LatestUpdatedOn,
                Coupon = x.CouponCode,
                Items = x.OrderItems.Count(),
                BillingAddressId = x.BillingAddressId,
                BillingAddressAddressLine1 = x.BillingAddress.AddressLine1,
                BillingAddressAddressLine2 = x.BillingAddress.AddressLine2,
                BillingAddressContactName = x.BillingAddress.ContactName,
                BillingAddressCountryName = x.BillingAddress.Country.Name,
                BillingAddressDistrictName = x.BillingAddress.District.Name,
                BillingAddressZipCode = x.BillingAddress.ZipCode,
                BillingAddressPhone = x.BillingAddress.Phone,
                BillingAddressStateOrProvinceName = x.BillingAddress.StateOrProvince.Name,
                ShippingAddressAddressLine1 = x.ShippingAddress.AddressLine1,
                ShippingAddressAddressLine2 = x.ShippingAddress.AddressLine2,
                ShippingAddressId = x.ShippingAddressId,
                ShippingAddressContactName = x.ShippingAddress.ContactName,
                ShippingAddressCountryName = x.ShippingAddress.Country.Name,
                ShippingAddressDistrictName = x.ShippingAddress.District.Name,
                ShippingAddressPhone = x.ShippingAddress.Phone,
                ShippingAddressStateOrProvinceName = x.ShippingAddress.StateOrProvince.Name,
                ShippingAddressZipCode = x.ShippingAddress.ZipCode
            })
            .ToListAsync();

        foreach (var order in orders)
        {
            order.SubtotalString = _currencyService.FormatCurrency(order.Subtotal);
            order.DiscountAmountString = _currencyService.FormatCurrency(order.DiscountAmount);
            order.SubtotalWithDiscountString = _currencyService.FormatCurrency(order.SubtotalWithDiscount);
            order.TaxAmountString = _currencyService.FormatCurrency(order.TaxAmount);
            order.ShippingAmountString = _currencyService.FormatCurrency(order.ShippingAmount);
            order.PaymentFeeAmountString = _currencyService.FormatCurrency(order.PaymentFeeAmount);
            order.OrderTotalString = _currencyService.FormatCurrency(order.OrderTotal);
        }

        return ToCsv(CsvConverter.ExportCsv(orders));
    }

    public async Task<byte[]> ExportOrderLines(SmartTableParam param)
    {
        var query = _orderItemRepository.Query();
        var orderIds = ApplyFilter(_orderRepository.Query(), param.ReadFilter<OrderGridFilter>()).Select(o => o.Id);
        query = query.Where(x => orderIds.Contains(x.Order.Id));

        var orderItems = await query
            .Select(x => new OrderLineExportVm()
            {
                Id = x.Id,
                OrderStatus = (int)x.Order.OrderStatus,
                IsMasterOrder = x.Order.IsMasterOrder,
                DiscountAmount = x.Order.DiscountAmount,
                CreatedOn = x.Order.CreatedOn,
                OrderStatusString = x.Order.OrderStatus.ToString(),
                PaymentFeeAmount = x.Order.PaymentFeeAmount,
                OrderTotal = x.Order.OrderTotal,
                Subtotal = x.Order.SubTotal,
                SubtotalWithDiscount = x.Order.SubTotalWithDiscount,
                PaymentMethod = x.Order.PaymentMethod,
                ShippingAmount = x.Order.ShippingFeeAmount,
                ShippingMethod = x.Order.ShippingMethod,
                TaxAmount = x.Order.TaxAmount,
                CustomerId = x.Order.CustomerId,
                CustomerName = x.Order.Customer.FullName,
                CustomerEmail = x.Order.Customer.Email,
                LatestUpdatedOn = x.Order.LatestUpdatedOn,
                Coupon = x.Order.CouponCode,
                Items = x.Order.OrderItems.Count(),
                BillingAddressId = x.Order.BillingAddressId,
                BillingAddressAddressLine1 = x.Order.BillingAddress.AddressLine1,
                BillingAddressAddressLine2 = x.Order.BillingAddress.AddressLine2,
                BillingAddressContactName = x.Order.BillingAddress.ContactName,
                BillingAddressCountryName = x.Order.BillingAddress.Country.Name,
                BillingAddressDistrictName = x.Order.BillingAddress.District.Name,
                BillingAddressZipCode = x.Order.BillingAddress.ZipCode,
                BillingAddressPhone = x.Order.BillingAddress.Phone,
                BillingAddressStateOrProvinceName = x.Order.BillingAddress.StateOrProvince.Name,
                ShippingAddressAddressLine1 = x.Order.ShippingAddress.AddressLine1,
                ShippingAddressAddressLine2 = x.Order.ShippingAddress.AddressLine2,
                ShippingAddressId = x.Order.ShippingAddressId,
                ShippingAddressContactName = x.Order.ShippingAddress.ContactName,
                ShippingAddressCountryName = x.Order.ShippingAddress.Country.Name,
                ShippingAddressDistrictName = x.Order.ShippingAddress.District.Name,
                ShippingAddressPhone = x.Order.ShippingAddress.Phone,
                ShippingAddressStateOrProvinceName = x.Order.ShippingAddress.StateOrProvince.Name,
                ShippingAddressZipCode = x.Order.ShippingAddress.ZipCode,
                OrderLineDiscountAmount = x.DiscountAmount,
                OrderLineQuantity = x.Quantity,
                OrderLineTaxAmount = x.TaxAmount,
                OrderLineTaxPercent = x.TaxPercent,
                OrderLineId = x.Id,
                ProductId = x.ProductId,
                ProductName = x.Product.Name,
                ProductPrice = x.ProductPrice
            })
            .ToListAsync();

        foreach (var item in orderItems)
        {
            item.SubtotalString = _currencyService.FormatCurrency(item.Subtotal);
            item.DiscountAmountString = _currencyService.FormatCurrency(item.DiscountAmount);
            item.SubtotalWithDiscountString = _currencyService.FormatCurrency(item.SubtotalWithDiscount);
            item.TaxAmountString = _currencyService.FormatCurrency(item.TaxAmount);
            item.ShippingAmountString = _currencyService.FormatCurrency(item.ShippingAmount);
            item.PaymentFeeAmountString = _currencyService.FormatCurrency(item.PaymentFeeAmount);
            item.OrderTotalString = _currencyService.FormatCurrency(item.OrderTotal);
            item.OrderLineTaxAmountString = _currencyService.FormatCurrency(item.OrderLineTaxAmount);
            item.OrderLineProductPriceString = _currencyService.FormatCurrency(item.ProductPrice);
            item.OrderLineDiscountAmountString = _currencyService.FormatCurrency(item.OrderLineDiscountAmount);
            item.OrderLineTotalString = _currencyService.FormatCurrency(item.OrderLineTotal);
            item.OrderLineRowTotalString = _currencyService.FormatCurrency(item.OrderLineRowTotal);
        }

        return ToCsv(CsvConverter.ExportCsv(orderItems));
    }

    public Task<Result<byte[]>> RenderInvoice(long id, CancellationToken cancellationToken) => RenderInvoices([id], cancellationToken);

    public async Task<Result<byte[]>> RenderInvoices(string ids, CancellationToken cancellationToken)
    {
        var parsed = (ids ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(x => long.TryParse(x, NumberStyles.None, CultureInfo.InvariantCulture, out var id) ? id : 0).Distinct().ToList();
        return parsed.Count == 0 || parsed.Contains(0) ? Result.Fail<byte[]>("Select at least one order.")
            : parsed.Count > MaxInvoices ? Result.Fail<byte[]>("At most 50 invoices can be printed at a time.")
            : await RenderInvoices(parsed, cancellationToken);
    }

    private const int MaxInvoices = 50;

    private async Task<Result<byte[]>> RenderInvoices(IReadOnlyList<long> ids, CancellationToken cancellationToken)
    {
        var models = new List<OrderDetailVm>();
        foreach (var id in ids)
        {
            var invoice = await Invoice(id, cancellationToken);
            if (!invoice.Success)
            {
                return Result.Fail<byte[]>(invoice.Error);
            }

            models.Add(invoice.Value);
        }

        var html = await _templateRenderer.RenderAsync<InvoicePdf>(new Dictionary<string, object> { [nameof(InvoicePdf.Models)] = models });
        return Result.Ok(await _pdfConverter.ConvertAsync(html, cancellationToken));
    }

    private async Task<Result<OrderDetailVm>> Invoice(long id, CancellationToken cancellationToken)
    {
        var order = await _orderRepository.Query()
            .Include(x => x.ShippingAddress).ThenInclude(x => x.District)
            .Include(x => x.ShippingAddress).ThenInclude(x => x.StateOrProvince)
            .Include(x => x.ShippingAddress).ThenInclude(x => x.Country)
            .Include(x => x.OrderItems).ThenInclude(x => x.Product)
            .Include(x => x.OrderItems).ThenInclude(x => x.Product).ThenInclude(x => x.OptionCombinations).ThenInclude(x => x.Option)
            .Include(x => x.Customer)
            .FirstOrDefaultAsync(x => x.Id == id, cancellationToken);

        var access = await CheckAccess(order);
        if (!access.Success)
        {
            return Result.Fail<OrderDetailVm>(access.Error);
        }

        var model = new OrderDetailVm(_currencyService)
        {
            Id = order.Id,
            CreatedOn = order.CreatedOn,
            OrderStatus = (int)order.OrderStatus,
            OrderStatusString = order.OrderStatus.ToString(),
            CustomerId = order.CustomerId,
            CustomerName = order.Customer.FullName,
            CustomerEmail = order.Customer.Email,
            ShippingMethod = order.ShippingMethod,
            PaymentMethod = order.PaymentMethod,
            PaymentFeeAmount = order.PaymentFeeAmount,
            Subtotal = order.SubTotal,
            DiscountAmount = order.DiscountAmount,
            SubTotalWithDiscount = order.SubTotalWithDiscount,
            TaxAmount = order.TaxAmount,
            ShippingAmount = order.ShippingFeeAmount,
            OrderTotal = order.OrderTotal,
            ShippingAddress = new ShippingAddressVm
            {
                AddressLine1 = order.ShippingAddress.AddressLine1,
                CityName = order.ShippingAddress.City,
                ZipCode = order.ShippingAddress.ZipCode,
                ContactName = order.ShippingAddress.ContactName,
                DistrictName = order.ShippingAddress.District?.Name,
                StateOrProvinceName = order.ShippingAddress.StateOrProvince.Name,
                Phone = order.ShippingAddress.Phone
            },
            OrderItems = [.. order.OrderItems.Select(x => new OrderItemVm(_currencyService)
            {
                Id = x.Id,
                ProductId = x.Product.Id,
                ProductName = x.Product.Name,
                ProductPrice = x.ProductPrice,
                Quantity = x.Quantity,
                DiscountAmount = x.DiscountAmount,
                TaxAmount = x.TaxAmount,
                TaxPercent = x.TaxPercent,
                VariationOptions = OrderItemVm.GetVariationOption(x.Product)
            })]
        };

        return Result.Ok(model);
    }

    private Task<IQueryable<Order>> VisibleOrders() => Task.FromResult(_orderRepository.Query());

    public async Task<Result<OrderStockInfo>> GetStock(long id)
    {
        var order = await _orderRepository.Query().FirstOrDefaultAsync(x => x.Id == id);
        var access = await CheckAccess(order);
        return access.Success ? Result.Ok(await _orderStock.GetOrderStock(id)) : Result.Fail<OrderStockInfo>(access.Error);
    }

    private static Task<Result> CheckAccess(Order order) =>
        Task.FromResult(order == null ? Result.Fail(ResultErrors.NotFound) : Result.Ok());

    private IQueryable<Order> ApplyFilter(IQueryable<Order> query, OrderGridFilter filter)
    {
        if (filter.Id.HasValue)
        {
            query = query.Where(x => x.Id == filter.Id.Value);
        }

        if (filter.CustomerId.HasValue)
        {
            // The sellers' parts of an order are not orders of their own for the customer.
            query = query.Where(x => x.CustomerId == filter.CustomerId.Value && x.ParentId == null);
        }

        if (filter.Ids.Count > 0)
        {
            query = query.Where(x => filter.Ids.Contains(x.Id));
        }

        if (filter.Status.HasValue)
        {
            var status = (OrderStatus)filter.Status.Value;
            query = query.Where(x => x.OrderStatus == status);
        }

        if (filter.Statuses.Count > 0)
        {
            var statuses = filter.Statuses.Select(x => (OrderStatus)x).ToList();
            query = query.Where(x => statuses.Contains(x.OrderStatus));
        }

        query = Search(query, filter.Search);

        if (!string.IsNullOrWhiteSpace(filter.CustomerName))
        {
            query = query.WhereContainsText(x => x.Customer.FullName, filter.CustomerName);
        }

        if (filter.PaymentMethods.Count > 0)
        {
            query = query.Where(x => filter.PaymentMethods.Contains(x.PaymentMethod));
        }

        var channels = filter.Channels
            .Select(x => x?.Trim().ToLowerInvariant() switch { "pos" => SalesChannel.Pos, "online" => (SalesChannel?)SalesChannel.Online, _ => null })
            .Where(x => x.HasValue)
            .Select(x => x.Value)
            .Distinct()
            .ToList();
        if (channels.Count > 0)
        {
            query = query.Where(x => channels.Contains(x.SalesChannel));
        }

        query = query.WhereInDateRange(x => x.CreatedOn, filter.Created);
        query = query.WhereInNumberRange(x => x.OrderTotal, filter.Total);
        return query;
    }

    private IQueryable<Order> Search(IQueryable<Order> query, string term)
    {
        term = term?.Trim();
        if (string.IsNullOrEmpty(term))
        {
            return query;
        }

        var isNumber = long.TryParse(term.TrimStart('#'), NumberStyles.None, CultureInfo.InvariantCulture, out var number);
        if (term[0] == '#' && isNumber)
        {
            return query.Where(x => x.Id == number);
        }

        var byText = query
            .WhereContainsTextInAny(term, x => x.Customer.FullName, x => x.Customer.Email, x => x.ShippingAddress.ContactName, x => x.BillingAddress.ContactName)
            .Select(x => x.Id);
        var byTracking = _shipmentItemRepository.Query()
            .WhereContainsText(x => x.Shipment.TrackingNumber, term)
            .Select(x => x.Shipment.OrderId);
        var phone = TextSearch.PhoneDigits(term);
        return query.Where(x => (isNumber && x.Id == number)
            || byText.Contains(x.Id)
            || byTracking.Contains(x.Id)
            || (phone != null
                && (x.Customer.PhoneNumber.Replace(" ", "").Replace(".", "").Replace("-", "").Contains(phone)
                    || x.ShippingAddress.Phone.Replace(" ", "").Replace(".", "").Replace("-", "").Contains(phone)
                    || x.BillingAddress.Phone.Replace(" ", "").Replace(".", "").Replace("-", "").Contains(phone))));
    }

    private static ShippingAddressVm ToAddressVm(OrderAddress address) => address == null ? null : new ShippingAddressVm
    {
        ContactName = address.ContactName,
        Phone = address.Phone,
        // ShippingAddressVm.AddressLine2 is computed (district, city…): the street's second line joins the first.
        AddressLine1 = string.Join(", ", new[] { address.AddressLine1, address.AddressLine2 }.Where(x => !string.IsNullOrWhiteSpace(x))),
        CityName = address.City,
        ZipCode = address.ZipCode,
        DistrictName = address.District?.Name,
        StateOrProvinceName = address.StateOrProvince?.Name,
        CountryName = address.Country?.Name
    };

    /// <summary>MS Excel needs the BOM to display UTF-8 correctly.</summary>
    private static byte[] ToCsv(string csv) => [.. Encoding.UTF8.GetPreamble(), .. Encoding.UTF8.GetBytes(csv)];
}
