using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using VibeCommerce.Infrastructure;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Module.Catalog.Models;
using VibeCommerce.Module.Catalog.Services;
using VibeCommerce.Module.Core.BackOffice.Services;
using VibeCommerce.Module.Core.Services;
using VibeCommerce.Module.Inventory.Models;
using VibeCommerce.Module.Orders.BackOffice.ViewModels;
using VibeCommerce.Module.Orders.Events;
using VibeCommerce.Module.Orders.Models;
using VibeCommerce.Module.Orders.Services;
using VibeCommerce.Module.Orders.ViewModels;
using VibeCommerce.Module.Payments.Models;
using VibeCommerce.Module.Pricing.Services;
using VibeCommerce.Module.Shipments.Models;
using VibeCommerce.Module.Tax.Services;

namespace VibeCommerce.Module.Orders.BackOffice.Services;

/// <summary>
/// Changes the products of an order that has not been shipped: quantities, removed and added lines. Lines already sold keep
/// their price, tax rate and discount per unit; added products get today's selling price. The stock held for the order, its
/// total, the points it earned and the affiliate commission follow. No money moves: a higher total is still to be collected,
/// a lower one may be refunded.
/// </summary>
public interface IOrderEditService
{
    Task<Result<OrderLinesEditor>> Get(long orderId);

    /// <summary>What the order would become; nothing is saved.</summary>
    Task<Result<OrderLinesEditor>> Preview(long orderId, OrderLinesForm form);

    Task<Result> Save(long orderId, OrderLinesForm form);
}

public class OrderEditService(
    IRepository<Order> orderRepository,
    IRepository<OrderItem> orderItemRepository,
    IRepository<OrderHistory> orderHistoryRepository,
    IRepository<Product> productRepository,
    IRepository<Payment> paymentRepository,
    IRepository<PaymentRefund> refundRepository,
    IRepository<ReturnRequest> returnRequestRepository,
    IRepository<StockReservation> reservationRepository,
    IRepository<ShipmentItem> shipmentItemRepository,
    IProductPricingService pricing,
    ITaxService taxService,
    IOrderStockService orderStock,
    IRewardPointsService rewardPoints,
    IAffiliateCommissionService commissions,
    ICurrencyService currencyService,
    IMediaService mediaService,
    IBackOfficeContext backOffice,
    IConfiguration configuration) : IOrderEditService
{
    private static readonly OrderStatus[] Editable = [OrderStatus.New, OrderStatus.OnHold, OrderStatus.PaymentReceived, OrderStatus.Invoiced];

    private readonly IRepository<Order> _orderRepository = orderRepository;
    private readonly IRepository<OrderItem> _orderItemRepository = orderItemRepository;
    private readonly IRepository<OrderHistory> _orderHistoryRepository = orderHistoryRepository;
    private readonly IRepository<Product> _productRepository = productRepository;
    private readonly IRepository<Payment> _paymentRepository = paymentRepository;
    private readonly IRepository<PaymentRefund> _refundRepository = refundRepository;
    private readonly IRepository<ReturnRequest> _returnRequestRepository = returnRequestRepository;
    private readonly IRepository<StockReservation> _reservationRepository = reservationRepository;
    private readonly IRepository<ShipmentItem> _shipmentItemRepository = shipmentItemRepository;
    private readonly IProductPricingService _pricing = pricing;
    private readonly ITaxService _taxService = taxService;
    private readonly IOrderStockService _orderStock = orderStock;
    private readonly IRewardPointsService _rewardPoints = rewardPoints;
    private readonly IAffiliateCommissionService _commissions = commissions;
    private readonly ICurrencyService _currencyService = currencyService;
    private readonly IMediaService _mediaService = mediaService;
    private readonly IBackOfficeContext _backOffice = backOffice;
    private readonly IConfiguration _configuration = configuration;

    /// <summary>A line as it will be: an existing one (<see cref="Item"/>) or a product being added.</summary>
    private sealed record Line(OrderItem Item, Product Product, decimal Price, int Quantity, decimal TaxPercent, decimal Discount)
    {
        public decimal SubTotal => Price * Quantity;

        public decimal Tax => Quantity * (Price * TaxPercent / 100);

        public bool IsLocked => Item != null && Product.IsGiftCard;
    }

    private sealed record Plan(IList<Line> Lines, decimal OrderDiscount, decimal MaxOrderDiscount, decimal ShippingFee)
    {
        public decimal SubTotal => Lines.Sum(x => x.SubTotal);

        public decimal Tax => Lines.Sum(x => x.Tax);

        public decimal LineDiscount => Lines.Sum(x => x.Discount);

        public decimal Total(Order order) => SubTotal + Tax + ShippingFee + order.PaymentFeeAmount + order.ServiceChargeAmount
            - LineDiscount - OrderDiscount - order.RedeemedRewardPointsAmount - order.GiftCardAmount;
    }

    public async Task<Result<OrderLinesEditor>> Get(long orderId)
    {
        var order = await Load(orderId, tracking: false);
        if (order == null)
        {
            return Result.Fail<OrderLinesEditor>(ResultErrors.NotFound);
        }

        var lines = order.OrderItems.OrderBy(x => x.Id)
            .Select(x => new Line(x, x.Product, x.ProductPrice, x.Quantity, x.TaxPercent, x.DiscountAmount)).ToList();
        var goods = lines.Sum(x => x.SubTotal + x.Tax - x.Discount);
        var plan = new Plan(lines, OrderDiscount(order), Math.Max(goods, OrderDiscount(order)), order.ShippingFeeAmount);
        return Result.Ok(await Editor(order, plan, await Problem(order)));
    }

    public async Task<Result<OrderLinesEditor>> Preview(long orderId, OrderLinesForm form)
    {
        var order = await Load(orderId, tracking: false);
        if (order == null)
        {
            return Result.Fail<OrderLinesEditor>(ResultErrors.NotFound);
        }

        if (await Problem(order) is { } problem)
        {
            return Result.Fail<OrderLinesEditor>(problem);
        }

        var plan = await Compute(order, form);
        return plan.Success ? Result.Ok(await Editor(order, plan.Value, null)) : Result.Fail<OrderLinesEditor>(plan.Error);
    }

    public async Task<Result> Save(long orderId, OrderLinesForm form)
    {
        var userId = (await _backOffice.GetUser()).Id;
        using var transaction = _orderRepository.BeginTransaction();
        // Locks the order row: two staff members, a refund or a payment of the same order wait for each other.
        var version = await _orderRepository.Query().Where(x => x.Id == orderId).Select(x => (DateTimeOffset?)x.LatestUpdatedOn).FirstOrDefaultAsync();
        var now = DateTimeOffset.UtcNow;
        var locked = await _orderRepository.Query()
            .Where(x => x.Id == orderId && x.LatestUpdatedOn == version)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.LatestUpdatedOn, now).SetProperty(x => x.LatestUpdatedById, userId));
        if (version == null)
        {
            return Result.Fail(ResultErrors.NotFound);
        }

        if (locked == 0 || Version(version.Value) != form.Version)
        {
            return Result.Fail("The order was just changed elsewhere. Open it again to see the latest version.");
        }

        var order = await Load(orderId, tracking: true);
        if (await Problem(order) is { } problem)
        {
            return Result.Fail(problem);
        }

        var computed = await Compute(order, form);
        if (!computed.Success)
        {
            return Result.Fail(computed.Error);
        }

        var plan = computed.Value;
        var oldTotal = order.OrderTotal;
        var changes = Changes(order, plan);
        if (changes.Count == 0 && plan.OrderDiscount == OrderDiscount(order) && plan.ShippingFee == order.ShippingFeeAmount)
        {
            return Result.Fail("Nothing has changed.");
        }

        foreach (var line in plan.Lines)
        {
            var item = line.Item;
            if (item == null)
            {
                item = new OrderItem { Product = line.Product, ProductPrice = line.Price, TaxPercent = line.TaxPercent };
                order.AddOrderItem(item);
            }

            item.Quantity = line.Quantity;
            item.TaxAmount = line.Tax;
            item.DiscountAmount = line.Discount;
        }

        // Removed lines stay with 0 units until what is held for them is released.
        var removed = order.OrderItems.Where(x => plan.Lines.All(l => l.Item != x) && x.Id != 0).ToList();
        foreach (var item in removed)
        {
            item.Quantity = 0;
        }

        await _orderRepository.SaveChangesAsync();
        var adjusted = await _orderStock.Adjust(orderId, userId, "Sửa sản phẩm trong đơn");
        if (!adjusted.Success)
        {
            return adjusted;
        }

        foreach (var item in removed)
        {
            order.OrderItems.Remove(item);
            _orderItemRepository.Remove(item);
        }

        order.SubTotal = plan.SubTotal;
        order.TaxAmount = plan.Tax;
        order.DiscountAmount = plan.LineDiscount + plan.OrderDiscount;
        order.SubTotalWithDiscount = order.SubTotal - order.DiscountAmount;
        order.ShippingFeeAmount = plan.ShippingFee;
        order.OrderTotal = plan.Total(order);
        // The status stays: no OrderChanged, as for the addresses.
        _orderHistoryRepository.Add(new OrderHistory
        {
            OrderId = orderId,
            OldStatus = order.OrderStatus,
            NewStatus = order.OrderStatus,
            CreatedById = userId,
            CreatedOn = now,
            Note = HistoryNote(form.Note, changes, oldTotal, order.OrderTotal)
        });
        await _orderRepository.SaveChangesAsync();
        await _rewardPoints.AdjustForOrder(order.CustomerId, orderId, OrderRewardPointsHandler.AmountPaid(order));
        await _commissions.SyncLines(orderId);
        transaction.Commit();
        return Result.Ok();
    }

    private Task<Order> Load(long orderId, bool tracking)
    {
        var query = _orderRepository.Query()
            .Include(x => x.ShippingAddress)
            .Include(x => x.OrderItems).ThenInclude(x => x.Product).ThenInclude(x => x.ThumbnailImage)
            .Include(x => x.OrderItems).ThenInclude(x => x.Product).ThenInclude(x => x.OptionCombinations).ThenInclude(x => x.Option)
            .AsSplitQuery();
        return (tracking ? query : query.AsNoTracking()).FirstOrDefaultAsync(x => x.Id == orderId);
    }

    private static string Version(DateTimeOffset updatedOn) => updatedOn.ToUnixTimeMilliseconds().ToString();

    /// <summary>The discount on the whole order (coupon, order promotions), besides those of the lines.</summary>
    private static decimal OrderDiscount(Order order) => Math.Max(0, order.DiscountAmount - order.OrderItems.Sum(x => x.DiscountAmount));

    private async Task<string> Problem(Order order)
    {
        if (order.SalesChannel == SalesChannel.Pos)
        {
            return "Items of an order sold at the counter cannot be changed.";
        }

        if (order.IsMasterOrder || order.ParentId != null)
        {
            return "The order has goods of other sellers, so its items cannot be changed.";
        }

        if (order.OrderStatus == OrderStatus.PendingPayment)
        {
            return "The customer is paying for this order. Wait for the payment, or put the order on hold before editing it.";
        }

        if (!Editable.Contains(order.OrderStatus))
        {
            return "The order has been shipped or closed, so its items cannot be changed.";
        }

        if (await _shipmentItemRepository.Query().AnyAsync(x => x.Shipment.OrderId == order.Id
            && x.Shipment.Status != ShipmentStatus.Cancelled && x.Shipment.Status != ShipmentStatus.Returned))
        {
            return "The order has a shipment. Cancel the shipment before changing the items.";
        }

        return await _reservationRepository.Query().AnyAsync(x => x.OrderId == order.Id && (x.IssuedQuantity > 0 || x.ReturnedQuantity > 0))
            || await _returnRequestRepository.Query().AnyAsync(x => x.OrderId == order.Id)
            ? "The goods have left the warehouse, so the items cannot be changed."
            : null;
    }

    private async Task<Result<Plan>> Compute(Order order, OrderLinesForm form)
    {
        var wanted = form.Lines.Where(x => x.Quantity > 0).ToList();
        if (wanted.Count == 0)
        {
            return Result.Fail<Plan>("An order needs at least one item. To drop the whole order, change its status to Canceled.");
        }

        if (wanted.Any(x => x.Quantity > 100_000))
        {
            return Result.Fail<Plan>("The quantity is too large.");
        }

        var lines = new List<Line>();
        foreach (var item in order.OrderItems.OrderBy(x => x.Id))
        {
            var quantity = wanted.FirstOrDefault(x => x.Id == item.Id)?.Quantity ?? 0;
            if (item.Product.IsGiftCard && quantity != item.Quantity)
            {
                return Result.Fail<Plan>("The gift card of this line has been issued, so the line cannot be changed.");
            }

            if (quantity > 0)
            {
                lines.Add(new Line(item, item.Product, item.ProductPrice, quantity, item.TaxPercent,
                    quantity == item.Quantity ? item.DiscountAmount : Math.Round(item.DiscountAmount * quantity / item.Quantity, 4)));
            }
        }

        var added = wanted.Where(x => x.Id == null).ToList();
        if (wanted.Any(x => x.Id != null && order.OrderItems.All(i => i.Id != x.Id)))
        {
            return Result.Fail<Plan>("The order was just changed elsewhere. Open it again to see the latest version.");
        }

        if (added.Count > 0)
        {
            var ids = added.Select(x => x.ProductId).ToList();
            if (ids.Distinct().Count() != ids.Count || lines.Any(x => ids.Contains(x.Product.Id)))
            {
                return Result.Fail<Plan>("The product is already in the order: change the quantity of that line.");
            }

            var products = await _productRepository.Query().Where(x => ids.Contains(x.Id))
                .Include(x => x.ThumbnailImage).Include(x => x.OptionCombinations).ThenInclude(x => x.Option)
                .ToDictionaryAsync(x => x.Id);
            var taxIncluded = _configuration.GetValue<bool>("Catalog.IsProductPriceIncludeTax");
            var customerPrices = await _pricing.GetCustomerPrices(order.CustomerId, ids);
            foreach (var line in added)
            {
                if (!products.TryGetValue(line.ProductId, out var product) || product.IsDeleted || !product.IsPublished || !product.IsAllowToOrder || product.IsCallForPricing || product.HasOptions)
                {
                    return Result.Fail<Plan>("One of the products is no longer on sale. Remove it from the list.");
                }

                if (product.IsGiftCard || product.VendorId != null)
                {
                    return Result.Fail<Plan>("Gift cards and other sellers' goods cannot be added to a placed order.");
                }

                var selling = _pricing.CalculateProductPrice(product, customerPrices);
                var full = selling.OldPrice ?? selling.Price;
                var percent = await _taxService.GetTaxPercent(product.TaxClassId, order.ShippingAddress.CountryId, order.ShippingAddress.StateOrProvinceId, order.ShippingAddress.ZipCode);
                lines.Add(new Line(null, product, taxIncluded ? full / (1 + percent / 100) : full, line.Quantity, percent, line.Quantity * (full - selling.Price)));
            }
        }

        var goods = Math.Max(0, lines.Sum(x => x.SubTotal + x.Tax - x.Discount));
        // Kept as it was; taken down in proportion when there are fewer goods, so a percentage never becomes a larger one.
        var oldGoods = order.OrderItems.Sum(x => x.ProductPrice * x.Quantity + x.TaxAmount - x.DiscountAmount);
        var current = OrderDiscount(order);
        var suggested = goods < oldGoods && oldGoods > 0 ? Round(current * goods / oldGoods) : current;
        var discount = form.OrderDiscount ?? suggested;
        var shipping = form.ShippingFee ?? order.ShippingFeeAmount;
        if (discount < 0 || shipping < 0)
        {
            return Result.Fail<Plan>("Amounts cannot be negative.");
        }

        // An order-total discount may include the shipping fee.
        var maxDiscount = goods + shipping;
        if (discount > maxDiscount)
        {
            return Result.Fail<Plan>("The discount is larger than the goods.");
        }

        var plan = new Plan(lines, discount, maxDiscount, shipping);
        return plan.Total(order) < order.PaymentFeeAmount + order.ServiceChargeAmount
            ? Result.Fail<Plan>("The new total is below what was paid with points and gift cards. Cancel the order and create a new one.")
            : Result.Ok(plan);
    }

    private decimal Round(decimal amount) => Math.Round(amount, Math.Clamp(_configuration.GetValue("Global.CurrencyDecimalPlace", 0), 0, 4), MidpointRounding.AwayFromZero);

    private async Task<OrderLinesEditor> Editor(Order order, Plan plan, string problem)
    {
        var paid = await _paymentRepository.Query().Where(x => x.OrderId == order.Id && x.Status == PaymentStatus.Succeeded).SumAsync(x => (decimal?)x.Amount) ?? 0;
        var refunded = await _refundRepository.Query().Where(x => x.OrderId == order.Id && x.Status == RefundStatus.Succeeded).SumAsync(x => (decimal?)x.Amount) ?? 0;
        return new OrderLinesEditor(problem, Version(order.LatestUpdatedOn),
            [.. plan.Lines.Select(x => new OrderLineView(x.Item?.Id, x.Product.Id, x.Product.Name,
                string.Join(", ", OrderItemVm.GetVariationOption(x.Product).Select(v => $"{v.OptionName}: {v.Value}")), x.Product.Sku,
                _mediaService.GetThumbnailUrl(x.Product.ThumbnailImage), x.Price, x.Quantity, x.Item?.Quantity ?? 0, x.Discount, x.Tax,
                x.SubTotal + x.Tax - x.Discount, x.IsLocked, x.Product.StockTrackingIsEnabled ? Math.Max(0, x.Product.StockQuantity) : null))],
            new OrderLinesTotals(plan.SubTotal, plan.LineDiscount, plan.OrderDiscount, plan.MaxOrderDiscount, plan.Tax, plan.ShippingFee,
                order.PaymentFeeAmount + order.ServiceChargeAmount, order.RedeemedRewardPointsAmount, order.GiftCardAmount, plan.Total(order), order.OrderTotal, paid - refunded));
    }

    private static List<string> Changes(Order order, Plan plan)
    {
        var changes = new List<string>();
        foreach (var item in order.OrderItems.OrderBy(x => x.Id))
        {
            var line = plan.Lines.FirstOrDefault(x => x.Item == item);
            if (line == null)
            {
                changes.Add($"bỏ {item.Product.Name} × {item.Quantity}");
            }
            else if (line.Quantity != item.Quantity)
            {
                changes.Add($"{item.Product.Name}: {item.Quantity} → {line.Quantity}");
            }
        }

        changes.AddRange(plan.Lines.Where(x => x.Item == null).Select(x => $"thêm {x.Product.Name} × {x.Quantity}"));
        return changes;
    }

    private string HistoryNote(string note, List<string> changes, decimal oldTotal, decimal newTotal)
    {
        var text = string.Join(". ", new[]
        {
            string.IsNullOrWhiteSpace(note) ? null : note.Trim().TrimEnd('.'),
            changes.Count == 0 ? null : "Sửa sản phẩm: " + string.Join("; ", changes),
            oldTotal == newTotal ? null : $"Tổng tiền: {_currencyService.FormatCurrency(oldTotal)} → {_currencyService.FormatCurrency(newTotal)}"
        }.Where(x => x != null));
        return text.Length <= 1000 ? text : text[..999] + "…";
    }
}
