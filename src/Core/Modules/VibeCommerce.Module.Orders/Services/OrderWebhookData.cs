using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Orders.Models;

namespace VibeCommerce.Module.Orders.Services;

/// <summary>What webhooks tell about an order: everything accounting software needs, without the app's internals.</summary>
public interface IOrderWebhookData
{
    /// <param name="previousStatus">Status before the change; null = not a change of status.</param>
    Task<object> Get(long orderId, OrderStatus? previousStatus = null);
}

public class OrderWebhookData(IRepository<Order> orderRepository, IConfiguration configuration) : IOrderWebhookData
{
    private readonly IRepository<Order> _orderRepository = orderRepository;
    private readonly IConfiguration _configuration = configuration;

    public async Task<object> Get(long orderId, OrderStatus? previousStatus = null)
    {
        // Tracked on purpose: inside the transaction of the change, the values in memory are the newest.
        var order = await _orderRepository.Query()
            .Include(x => x.Customer)
            .Include(x => x.OrderItems).ThenInclude(x => x.Product)
            .Include(x => x.ShippingAddress).ThenInclude(x => x.District)
            .Include(x => x.ShippingAddress).ThenInclude(x => x.StateOrProvince)
            .Include(x => x.ShippingAddress).ThenInclude(x => x.Country)
            .AsSplitQuery()
            .FirstOrDefaultAsync(x => x.Id == orderId);
        if (order == null)
        {
            return null;
        }

        var address = order.ShippingAddress;
        return new
        {
            order.Id,
            Status = order.OrderStatus.ToString(),
            PreviousStatus = previousStatus?.ToString(),
            Channel = order.SalesChannel.ToString(),
            order.CreatedOn,
            Currency = StoreCurrency.FindByCulture(_configuration["Global.CurrencyCulture"])?.Code,
            Customer = new { Id = order.CustomerId, order.Customer?.FullName, Email = RealEmail(order.Customer?.Email), Phone = order.Customer?.PhoneNumber },
            order.PaymentMethod,
            order.ShippingMethod,
            order.CouponCode,
            Note = order.OrderNote,
            Items = order.OrderItems.OrderBy(x => x.Id).Select(x => new
            {
                x.Id,
                x.ProductId,
                x.Product?.Sku,
                x.Product?.Name,
                x.Quantity,
                UnitPrice = x.ProductPrice,
                x.DiscountAmount,
                x.TaxPercent,
                x.TaxAmount
            }).ToList(),
            Totals = new
            {
                order.SubTotal,
                order.DiscountAmount,
                order.SubTotalWithDiscount,
                order.ShippingFeeAmount,
                order.PaymentFeeAmount,
                order.ServiceChargeAmount,
                order.TaxAmount,
                order.RedeemedRewardPointsAmount,
                order.GiftCardAmount,
                Total = order.OrderTotal
            },
            ShippingAddress = address == null ? null : new
            {
                address.ContactName,
                address.Phone,
                address.AddressLine1,
                address.AddressLine2,
                District = address.District?.Name,
                StateOrProvince = address.StateOrProvince?.Name,
                address.City,
                address.ZipCode,
                address.CountryId,
                Country = address.Country?.Name
            }
        };
    }

    /// <summary>Customers made at the counter or by staff without an email have a made-up address.</summary>
    private static string RealEmail(string email) => email?.EndsWith(".invalid", System.StringComparison.OrdinalIgnoreCase) == true ? null : email;
}
