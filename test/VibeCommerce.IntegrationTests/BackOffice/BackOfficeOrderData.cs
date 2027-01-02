using System.Threading.Tasks;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Orders.Models;

namespace VibeCommerce.IntegrationTests.BackOffice;

public static class BackOfficeOrderData
{
    /// <summary>An order without lines: enough for payments, addresses and searching.</summary>
    public static async Task<Order> Order(VibeDbContext db, decimal total = 100_000, string method = "CashOnDelivery", OrderStatus status = OrderStatus.New, long? parentId = null,
        string customerName = "Khách thử", string contact = "Nguyễn Văn Nhận", string phone = "0909 123 456")
    {
        var customer = await TestData.Customer(db, customerName);
        var order = new Order
        {
            CustomerId = customer.Id,
            CreatedById = TestData.AdminId,
            LatestUpdatedById = TestData.AdminId,
            OrderStatus = status,
            OrderTotal = total,
            SubTotal = total,
            PaymentMethod = method,
            ParentId = parentId,
            ShippingAddress = Address(contact, phone),
            BillingAddress = Address(contact, phone)
        };
        db.Add(order);
        await db.SaveChangesAsync();
        return order;
    }

    private static OrderAddress Address(string contact, string phone) =>
        new() { ContactName = contact, Phone = phone, AddressLine1 = "1 Lê Lợi", CountryId = "VN", StateOrProvinceId = 79 };
}
