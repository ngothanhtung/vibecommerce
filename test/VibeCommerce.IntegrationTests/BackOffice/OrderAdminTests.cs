using System;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VibeCommerce.Module.Catalog.BackOffice.Services;
using VibeCommerce.Module.Core.BackOffice.Services;
using VibeCommerce.Module.Core.BackOffice.ViewModels;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Orders.BackOffice.Services;
using VibeCommerce.Module.Orders.BackOffice.ViewModels;
using VibeCommerce.Module.Orders.Models;
using VibeCommerce.Module.Shipments.Models;
using Xunit;

namespace VibeCommerce.IntegrationTests.BackOffice;

/// <summary>Finding records by what staff have at hand, and correcting an order's addresses.</summary>
[Collection(PosCollection.Name)]
public class OrderAdminTests(PosApiFactory factory)
{
    [Fact]
    public async Task An_order_is_found_by_number_phone_email_name_and_recipient()
    {
        await factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            var order = await BackOfficeOrderData.Order(db, customerName: "Lý Thường Kiệt", contact: "Đặng Thị Nhận Hàng", phone: "0987.654 321");
            await BackOfficeOrderData.Order(db, customerName: "Người khác", contact: "Ai đó", phone: "0911111111");
            var email = (await db.Users.FindAsync(order.CustomerId)).Email;
            var orders = services.New<OrderAdminService>();
            async Task<long[]> Find(string term) => [.. (await orders.GetGrid(BackOfficeServices.Grid("Search", term))).Items.Select(x => x.Id)];

            Assert.Equal([order.Id], await Find($"#{order.Id}"));
            Assert.Contains(order.Id, await Find(order.Id.ToString()));
            foreach (var term in new[] { "ly thuong kiet", "dang thi nhan", email, "0987654321", "0987 654 321", "+84 987 654 321", "84987654321", "654321" })
            {
                Assert.Equal([order.Id], await Find(term));
            }

            Assert.Empty(await Find("không có ai tên này"));
            Assert.Empty(await Find("100%"));
        });
    }

    [Fact]
    public async Task A_customer_is_found_by_phone()
    {
        await factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            var customer = await TestData.Customer(db, "Khách có số");
            customer.PhoneNumber = "0936 555 777";
            await db.SaveChangesAsync();
            var customers = services.New<CustomerAdminService>();
            Assert.Equal(customer.Id, Assert.Single(customers.GetGrid(BackOfficeServices.Grid("Search", "0936555777")).Items).Id);
            Assert.Equal(customer.Id, Assert.Single(await customers.QuickSearch(new() { Search = "+84936555777" })).Id);
        });
    }

    [Fact]
    public async Task A_new_customer_needs_only_a_name_and_a_phone_number()
    {
        await factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            var customers = services.New<CustomerAdminService>();

            var created = await customers.QuickCreate(new() { FullName = " Khách gọi điện ", PhoneNumber = "0977 123 456" });
            Assert.True(created.Success, created.Error);
            var user = await db.Users.Include(x => x.Roles).SingleAsync(x => x.Id == created.Value.Id);
            Assert.Equal(("Khách gọi điện", "0977 123 456", null, null), (user.FullName, user.PhoneNumber, user.Email, user.PasswordHash));
            Assert.Equal(AccountType.Customer, user.AccountType);
            Assert.Equal(CustomerAdminService.CustomerRoleId, Assert.Single(user.Roles).RoleId);
            Assert.Equal(user.Id, Assert.Single(await customers.QuickSearch(new() { Search = "0977123456" })).Id);

            var email = TestData.Unique("quick") + "@example.com";
            Assert.Equal(email, (await customers.QuickCreate(new() { FullName = "Có email", PhoneNumber = "0977123457", Email = email })).Value.Email);

            async Task Refused(string error, QuickCustomerForm form) => Assert.Equal(error, (await customers.QuickCreate(form)).Error);
            await Refused("This email is already used by another account.", new() { FullName = "Trùng", PhoneNumber = "0977123458", Email = email.ToUpperInvariant() });
            await Refused("Invalid email.", new() { FullName = "Sai", PhoneNumber = "0977123458", Email = "abc" });
            await Refused("Invalid phone number.", new() { FullName = "Sai", PhoneNumber = "không có" });
            await Refused("Invalid phone number.", new() { FullName = "Sai" });
            await Refused("Enter the customer's full name.", new() { FullName = " ", PhoneNumber = "0977123458" });
        });
    }

    [Fact]
    public async Task A_product_is_found_by_the_sku_or_barcode_of_its_variants()
    {
        await factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            var sku = TestData.Unique("VAR");
            var (parent, variants) = await TestData.ProductWithVariants(db, 10, false, sku + "-S", sku + "-M");
            variants[1].Gtin = TestData.Unique("893");
            await db.SaveChangesAsync();
            var products = services.New<ProductAdminService>(services.New<TranslationAdminService>());
            async Task<long[]> Find(string term)
            {
                var param = BackOfficeServices.Grid("Search", term);
                param.Search.PredicateObject["IsVisibleIndividually"] = true;
                return [.. (await products.GetGrid(param)).Items.Select(x => x.Id)];
            }

            Assert.Equal([parent.Id], await Find(sku.ToLowerInvariant()));
            Assert.Equal([parent.Id], await Find(variants[1].Gtin));
            Assert.Equal([parent.Id], await Find(parent.Name));
        });
    }

    private static OrderAddressForm Address(string name, long state = 1, long? district = null) =>
        new() { ContactName = name, Phone = "0900000000", AddressLine1 = "9 Phố Mới", CountryId = "VN", StateOrProvinceId = state, DistrictId = district };

    [Fact]
    public async Task Addresses_change_before_shipping_and_leave_a_history_line()
    {
        await factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            var order = await BackOfficeOrderData.Order(db);
            var orders = services.New<OrderAdminService>();

            var result = await orders.UpdateAddresses(order.Id, new OrderAddressesForm { Shipping = Address("Người mới") });
            Assert.True(result.Success, result.Error);

            var saved = await TestData.Fresh<Order>(db).Include(x => x.ShippingAddress).Include(x => x.BillingAddress).SingleAsync(x => x.Id == order.Id);
            Assert.Equal(("Người mới", 1, null), (saved.ShippingAddress.ContactName, saved.ShippingAddress.StateOrProvinceId, saved.ShippingAddress.DistrictId));
            Assert.Equal("Người mới", saved.BillingAddress.ContactName);
            var history = await TestData.Fresh<OrderHistory>(db).SingleAsync(x => x.OrderId == order.Id);
            Assert.Equal(OrderStatus.New, history.NewStatus);
            Assert.Contains("Nguyễn Văn Nhận", history.Note);
            Assert.Contains("Người mới", history.Note);

            // A billing address of its own.
            Assert.True((await orders.UpdateAddresses(order.Id, new OrderAddressesForm { Shipping = Address("A"), Billing = Address("B") })).Success);
            var form = (await orders.GetAddresses(order.Id)).Value;
            Assert.Equal(("A", "B", null), (form.Shipping.ContactName, form.Billing.ContactName, form.Problem));

            // A ward of another province is refused, not a database error.
            var ward = new District { Name = "Phường thử", StateOrProvinceId = 79 };
            db.Add(ward);
            await db.SaveChangesAsync();
            Assert.False((await orders.UpdateAddresses(order.Id, new OrderAddressesForm { Shipping = Address("C", state: 1, district: ward.Id) })).Success);
            Assert.True((await orders.UpdateAddresses(order.Id, new OrderAddressesForm { Shipping = Address("C", state: 79, district: ward.Id) })).Success);
        });
    }

    [Theory]
    [InlineData(OrderStatus.Shipped)]
    [InlineData(OrderStatus.Complete)]
    [InlineData(OrderStatus.Canceled)]
    public async Task Addresses_of_a_finished_order_stay(OrderStatus status)
    {
        await factory.InScope(async services =>
        {
            var order = await BackOfficeOrderData.Order(services.GetRequiredService<VibeDbContext>(), status: status);
            var orders = services.New<OrderAdminService>();
            Assert.False((await orders.UpdateAddresses(order.Id, new OrderAddressesForm { Shipping = Address("X") })).Success);
            Assert.NotNull((await orders.GetAddresses(order.Id)).Value.Problem);
        });
    }

    [Fact]
    public async Task Addresses_stay_while_a_parcel_is_booked()
    {
        await factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            var order = await BackOfficeOrderData.Order(db);
            var product = await TestData.Product(db, 10);
            var item = new OrderItem { Product = product, ProductPrice = 10, Quantity = 1 };
            order.AddOrderItem(item);
            await db.SaveChangesAsync();
            var shipment = new Shipment { OrderId = order.Id, WarehouseId = 1, CreatedById = TestData.AdminId, CreatedOn = DateTimeOffset.UtcNow, LatestUpdatedOn = DateTimeOffset.UtcNow, Status = ShipmentStatus.Pending };
            shipment.Items.Add(new ShipmentItem { Shipment = shipment, OrderItemId = item.Id, ProductId = product.Id, Quantity = 1 });
            db.Add(shipment);
            await db.SaveChangesAsync();
            var orders = services.New<OrderAdminService>();
            Assert.False((await orders.UpdateAddresses(order.Id, new OrderAddressesForm { Shipping = Address("X") })).Success);

            shipment.Status = ShipmentStatus.Cancelled;
            await db.SaveChangesAsync();
            Assert.True((await orders.UpdateAddresses(order.Id, new OrderAddressesForm { Shipping = Address("X") })).Success);
        });
    }
}
