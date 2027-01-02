using System;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Module.Core.Emails;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Orders.Models;

namespace VibeCommerce.Module.Orders.Emails;

/// <summary>
/// Queues the emails to the customer of an order, in the caller's transaction. Only for the order the shopper placed, not for
/// the sellers' parts of it; customers without an email get nothing.
/// </summary>
public interface IOrderEmails
{
    Task Placed(Order order);

    /// <param name="historyId">The line of the order history that canceled it: an order reopened and canceled again is told twice.</param>
    Task Canceled(long orderId, long historyId);

    Task PaymentSucceeded(long orderId, long paymentId, decimal amount);

    Task RefundSucceeded(long orderId, long refundId, decimal amount);

    Task ShipmentDispatched(long shipmentId, long orderId, string carrier, string trackingNumber, string trackingUrl, DateTimeOffset? expectedOn);
}

public class OrderEmails(
    IEmailQueue queue,
    IRepository<Order> orderRepository,
    IRepository<User> userRepository,
    IRepository<StateOrProvince> provinceRepository,
    IRepository<District> districtRepository,
    IConfiguration configuration) : IOrderEmails
{
    private readonly IEmailQueue _queue = queue;
    private readonly IRepository<Order> _orderRepository = orderRepository;
    private readonly IRepository<User> _userRepository = userRepository;
    private readonly IRepository<StateOrProvince> _provinceRepository = provinceRepository;
    private readonly IRepository<District> _districtRepository = districtRepository;
    private readonly IConfiguration _configuration = configuration;

    public async Task Placed(Order order)
    {
        if (order.ParentId != null || order.Parent != null || !_queue.IsEnabled(EmailTypes.OrderPlaced))
        {
            return;
        }

        var customer = await _userRepository.Query().Where(x => x.Id == order.CustomerId).Select(x => new { x.Id, x.Email, x.FullName }).FirstAsync();
        if (!EmailQueue.CanReceive(customer.Email))
        {
            return;
        }

        var address = order.ShippingAddress;
        var province = await _provinceRepository.Query().Where(x => x.Id == address.StateOrProvinceId).Select(x => x.Name).FirstOrDefaultAsync();
        var district = address.DistrictId == null ? null
            : await _districtRepository.Query().Where(x => x.Id == address.DistrictId).Select(x => x.Name).FirstOrDefaultAsync();
        await _queue.Enqueue(Request(EmailTypes.OrderPlaced, $"order:{order.Id}:placed", order.Id, customer.Id, customer.Email, new OrderPlacedData
        {
            OrderId = order.Id,
            CustomerName = customer.FullName,
            CreatedOn = order.CreatedOn,
            AwaitingPayment = order.OrderStatus == OrderStatus.PendingPayment,
            ContactName = address.ContactName,
            Phone = address.Phone,
            AddressLine = address.AddressLine1,
            Area = string.Join(", ", new[] { district, province }.Where(x => !string.IsNullOrEmpty(x))),
            Lines = [.. order.OrderItems.Select(x => new OrderPlacedLine(x.Product?.Name, x.ProductPrice, x.Quantity))],
            Discount = order.DiscountAmount,
            PaymentFee = order.PaymentFeeAmount,
            ShippingFee = order.ShippingFeeAmount,
            ServiceCharge = order.ServiceChargeAmount,
            Tax = order.TaxAmount,
            RewardPoints = order.RedeemedRewardPointsAmount,
            GiftCards = order.GiftCardAmount,
            Total = order.OrderTotal,
            Currency = EmailCurrency.Read(_configuration)
        }));
    }

    public Task Canceled(long orderId, long historyId) => Notice(EmailTypes.OrderCanceled, $"order-history:{historyId}:canceled", orderId, null);

    public Task PaymentSucceeded(long orderId, long paymentId, decimal amount) =>
        Notice(EmailTypes.PaymentSucceeded, $"payment:{paymentId}:succeeded", orderId, amount);

    public Task RefundSucceeded(long orderId, long refundId, decimal amount) =>
        Notice(EmailTypes.RefundSucceeded, $"refund:{refundId}:succeeded", orderId, amount);

    public async Task ShipmentDispatched(long shipmentId, long orderId, string carrier, string trackingNumber, string trackingUrl, DateTimeOffset? expectedOn)
    {
        if (_queue.IsEnabled(EmailTypes.ShipmentDispatched) && await Customer(orderId) is { } order)
        {
            var request = Request(EmailTypes.ShipmentDispatched, $"shipment:{shipmentId}:dispatched", orderId, order.UserId, order.Email,
                new ShipmentDispatchedData(orderId, order.Name, carrier, trackingNumber, trackingUrl, expectedOn));
            request.BusinessType = "shipment";
            request.BusinessId = shipmentId;
            await _queue.Enqueue(request);
        }
    }

    private async Task Notice(string type, string key, long orderId, decimal? amount)
    {
        if (_queue.IsEnabled(type) && await Customer(orderId) is { } order)
        {
            await _queue.Enqueue(Request(type, key, orderId, order.UserId, order.Email,
                new OrderNoticeData(orderId, order.Name, amount ?? order.Total, EmailCurrency.Read(_configuration))));
        }
    }

    private static EmailRequest Request(string type, string key, long orderId, long userId, string email, object data) => new()
    {
        Key = $"{key}:customer",
        Type = type,
        RecipientUserId = userId,
        RecipientEmail = email,
        BusinessType = "order",
        BusinessId = orderId,
        Data = data
    };

    private sealed record OrderCustomer(long UserId, string Email, string Name, decimal Total);

    /// <summary>Null for a seller's part of an order.</summary>
    private Task<OrderCustomer> Customer(long orderId) =>
        _orderRepository.Query().Where(x => x.Id == orderId && x.ParentId == null)
            .Select(x => new OrderCustomer(x.CustomerId, x.Customer.Email, x.Customer.FullName, x.OrderTotal))
            .FirstOrDefaultAsync();
}
