using System;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VibeCommerce.Infrastructure.Templates;
using VibeCommerce.Module.Catalog.BackOffice.Services;
using VibeCommerce.Module.Catalog.BackOffice.ViewModels;
using VibeCommerce.Module.Catalog.Models;
using VibeCommerce.Module.Checkouts.Services;
using VibeCommerce.Module.Checkouts.ViewModels;
using VibeCommerce.Module.Core.BackOffice.Services;
using VibeCommerce.Module.Core.BackOffice.ViewModels;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Core.Services;
using VibeCommerce.Module.Inventory.Models;
using VibeCommerce.Module.Inventory.Services;
using VibeCommerce.Module.Orders.BackOffice.Services;
using VibeCommerce.Module.Orders.BackOffice.ViewModels;
using VibeCommerce.Module.Orders.Models;
using VibeCommerce.Module.Orders.Services;
using VibeCommerce.Module.Payments.Models;
using VibeCommerce.Module.Shipments.Models;
using VibeCommerce.Module.Shipments.Services;
using Xunit;

namespace VibeCommerce.IntegrationTests.BackOffice;

/// <summary>Customer detail, the bell, draft orders and changes on several rows.</summary>
[Collection(PosCollection.Name)]
public class StaffToolsTests(PosApiFactory factory)
{
    [Fact]
    public async Task A_customers_orders_add_up_without_the_lost_ones()
    {
        await factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            var order = await BackOfficeOrderData.Order(db, 300_000, status: OrderStatus.Complete);
            async Task Another(decimal total, OrderStatus status, long? parentId = null)
            {
                var other = await BackOfficeOrderData.Order(db, total, status: status, parentId: parentId);
                other.CustomerId = order.CustomerId;
                await db.SaveChangesAsync();
            }

            await Another(100_000, OrderStatus.New);
            await Another(900_000, OrderStatus.Canceled);
            // A seller's part of an order is not an order of its own.
            await Another(300_000, OrderStatus.New, order.Id);
            db.Add(new PaymentRefund { OrderId = order.Id, Amount = 50_000, Status = RefundStatus.Succeeded, PaymentMethod = "CashOnDelivery", RequestKey = Guid.NewGuid().ToString("N"), CreatedById = TestData.AdminId });
            await db.SaveChangesAsync();

            var orders = services.New<OrderAdminService>();
            var summary = await orders.GetCustomerSummary(order.CustomerId);
            Assert.Equal((3, 2, 350_000m, 175_000m), (summary.Orders, summary.SoldOrders, summary.TotalSpent, summary.AverageOrder));
            Assert.Equal(3, (await orders.GetGrid(BackOfficeServices.Grid("CustomerId", order.CustomerId))).TotalRecord);
            Assert.Equal(order.Id, Assert.Single((await orders.GetGrid(BackOfficeServices.Grid("Ids", new[] { order.Id }))).Items).Id);
        });
    }

    [Fact]
    public async Task A_customer_without_an_email_can_be_edited_and_given_one_later()
    {
        await factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            var customers = services.New<CustomerAdminService>();
            var id = (await customers.QuickCreate(new() { FullName = "Không email", PhoneNumber = "0977000111" })).Value.Id;
            var saved = await customers.Update(id, new CustomerForm { FullName = "Vẫn không email", PhoneNumber = "0977000111" });
            Assert.True(saved.Success, saved.Error);

            var email = TestData.Unique("later") + "@example.com";
            Assert.True((await customers.Update(id, new CustomerForm { FullName = "Có email", PhoneNumber = "0977000111", Email = email })).Success);
            var user = await TestData.Fresh<User>(db).SingleAsync(x => x.Id == id);
            Assert.Equal((email, email), (user.Email, user.UserName));
            Assert.Equal("Nhập email của khách hàng.", (await customers.Update(id, new CustomerForm { FullName = "Bỏ email" })).Error);
            Assert.Empty(await customers.GetAddresses(id));
            Assert.Null(await customers.GetAddresses(-1));
        });
    }

    [Fact]
    public async Task The_bell_tells_about_online_orders_failed_deliveries_and_low_stock()
    {
        await factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            var bell = services.New<NotificationAdminService>();
            await bell.MarkSeen(long.MaxValue);
            Assert.Equal(0, (await bell.GetLatest()).UnseenCount);

            // An order the customer placed.
            var warehouse = await db.Set<Warehouse>().OrderBy(x => x.Priority).ThenBy(x => x.Id).FirstAsync(x => x.IsActive && x.VendorId == null);
            var product = await TestData.Product(db, 10_000, trackStock: true);
            await TestData.Receive(services, warehouse.Id, product.Id, 5);
            (await db.Set<Stock>().SingleAsync(x => x.ProductId == product.Id)).MinQuantity = 3;
            await db.SaveChangesAsync();
            var customer = await TestData.Customer(db);
            async Task<Order> Order(long createdBy, int quantity)
            {
                var checkout = await services.GetRequiredService<ICheckoutService>().Create(customer.Id, createdBy, [new CartItemToCheckoutVm { ProductId = product.Id, Quantity = quantity }], null);
                var address = await TestData.SeededAddress(db);
                var created = await services.GetRequiredService<IOrderService>().CreateOrder(checkout.Id, "CashOnDelivery", 0, null, address, address, OrderStatus.New,
                    new OrderCreateOptions { InStoreShipping = true, AttachAffiliate = false });
                Assert.True(created.Success, created.Error);
                return created.Value;
            }

            var order = await Order(customer.Id, 2);
            var list = await bell.GetLatest();
            Assert.Equal(2, list.UnseenCount);
            var news = list.Items.Single(x => x.IsNew && x.Kind == StaffNotificationKinds.NewOrder);
            Assert.Equal((order.Id, 20_000m), (news.EntityId, news.Data["total"].GetValue<decimal>()));
            var low = list.Items.Single(x => x.IsNew && x.Kind == StaffNotificationKinds.LowStock);
            Assert.Equal((product.Id, 3, product.Name), (low.EntityId, low.Data["left"].GetValue<int>(), low.Data["product"].GetValue<string>()));

            // Seen; an order typed in by staff and the same product again on the same day are not news.
            await bell.MarkSeen(list.Items[0].Id);
            await Order(TestData.AdminId, 3);
            Assert.Equal(0, (await bell.GetLatest()).UnseenCount);

            var shipment = new Shipment { OrderId = order.Id, WarehouseId = warehouse.Id, CarrierId = ShippingCarriers.Manual, Status = ShipmentStatus.OutForDelivery, CreatedById = TestData.AdminId };
            db.Add(shipment);
            await db.SaveChangesAsync();
            await services.GetRequiredService<IShipmentTrackingService>().Apply(shipment.Id, new CarrierUpdate { Status = ShipmentStatus.DeliveryFailed, Reason = "Không nghe máy" }, ShipmentEventSource.Staff, TestData.AdminId);
            var failed = Assert.Single((await bell.GetLatest()).Items, x => x.IsNew);
            Assert.Equal((StaffNotificationKinds.ShipmentProblem, shipment.Id, "Không nghe máy"), (failed.Kind, failed.EntityId, failed.Data["reason"].GetValue<string>()));
        });
    }

    [Fact]
    public async Task A_draft_keeps_what_was_typed_and_becomes_one_order()
    {
        await factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            var customer = await TestData.Customer(db, "Khách đơn nháp");
            var product = await TestData.Product(db, 40_000);
            var drafts = services.New<DraftOrderAdminService>();
            Assert.False((await drafts.Create(new DraftOrderForm())).Success);
            var form = new DraftOrderForm
            {
                CustomerId = customer.Id,
                Items = [new() { ProductId = product.Id, Quantity = 2 }, new() { ProductId = product.Id, Quantity = 1 }],
                Address = new() { ContactName = "Người nhận", AddressLine1 = "1 Lê Lợi", CountryId = "VN", StateOrProvinceId = 79 },
                OrderNote = "Gọi lại chiều thứ năm"
            };
            var id = (await drafts.Create(form)).Value;
            var draft = (await drafts.Get(id)).Value;
            Assert.Equal((3, 40_000m, true), (Assert.Single(draft.Form.Items).Quantity, Assert.Single(draft.Products).Price, draft.Products[0].CanOrder));
            Assert.Equal(("Khách đơn nháp", "Người nhận", 79L), (draft.Customer.FullName, draft.Form.Address.ContactName, draft.Form.Address.StateOrProvinceId));
            var row = Assert.Single((await drafts.GetGrid(BackOfficeServices.Grid("Search", "chieu thu nam"))).Items, x => x.Id == id);
            Assert.Equal((3, 120_000m), (row.ItemCount, row.EstimatedTotal));

            form.Items = [new() { ProductId = product.Id, Quantity = 1 }];
            Assert.True((await drafts.Update(id, form)).Success);

            var checkouts = services.New<AdminCheckoutService>();
            async Task<Guid> Checkout() => (await checkouts.CreateForCustomer(new AdminCheckoutRequest { CustomerId = customer.Id, Items = [new() { ProductId = product.Id, Quantity = 1 }] })).Value.Id;
            var delivery = new DeliveryInformationVm
            {
                ShippingMethod = "Không có phương thức này",
                NewAddressForm = new() { ContactName = "Người nhận", AddressLine1 = "1 Lê Lợi", CountryId = "VN", StateOrProvinceId = 79 },
                UseShippingAddressAsBillingAddress = true
            };
            // An order that fails leaves the draft open.
            Assert.False((await checkouts.PlaceOrder(await Checkout(), delivery, id)).Success);
            Assert.Null((await TestData.Fresh<DraftOrder>(db).SingleAsync(x => x.Id == id)).CompletedOn);

            var checkoutId = await Checkout();
            var prices = (await checkouts.UpdateTaxAndShippingPrices(checkoutId, new TaxAndShippingPriceRequestVm { NewShippingAddress = new() { ContactName = "Người nhận", AddressLine1 = "1 Lê Lợi", CountryId = "VN", StateOrProvinceId = 79 } })).Value;
            delivery.ShippingMethod = prices.ShippingPrices[0].Name;
            var placed = await checkouts.PlaceOrder(checkoutId, delivery, id);
            Assert.True(placed.Success, placed.Error);
            Assert.Equal(placed.Value, (await drafts.Get(id)).Value.OrderId);
            db.ChangeTracker.Clear(); // a new request
            Assert.Equal("Đơn nháp này đã tạo thành đơn hàng.", (await drafts.Update(id, form)).Error);
            Assert.False((await checkouts.PlaceOrder(await Checkout(), delivery, id)).Success);
            Assert.DoesNotContain((await drafts.GetGrid(BackOfficeServices.Grid("Search", $"#{id}"))).Items, x => x.Id == id);
            Assert.Contains((await drafts.GetGrid(BackOfficeServices.Grid("State", "done"))).Items, x => x.Id == id);
            Assert.True((await drafts.Delete(id)).Success);
            Assert.NotNull(await TestData.Find<Order>(db, placed.Value));
        });
    }

    [Fact]
    public async Task Several_products_change_together()
    {
        await factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            var products = new[] { await TestData.Product(db, 1000), await TestData.Product(db, 1000) };
            var category = new Category { Name = TestData.Unique("cat"), Slug = TestData.Unique("cat"), IsPublished = true };
            db.Add(category);
            await db.SaveChangesAsync();
            long[] ids = [.. products.Select(x => x.Id)];
            var service = services.New<ProductAdminService>(services.New<TranslationAdminService>());
            async Task<int> Change(ProductBulkForm form)
            {
                form.Ids = ids;
                var result = await service.UpdateMany(form);
                Assert.True(result.Success, result.Error);
                return result.Value.Changed;
            }

            Assert.Equal(2, await Change(new() { IsPublished = false }));
            Assert.Equal(0, await Change(new() { IsPublished = false }));
            Assert.Equal(2, await Change(new() { AddCategoryId = category.Id }));
            Assert.Equal(0, await Change(new() { AddCategoryId = category.Id }));
            Assert.Equal(2, await TestData.Fresh<ProductCategory>(db).CountAsync(x => x.CategoryId == category.Id));
            Assert.Equal(2, await Change(new() { RemoveCategoryId = category.Id, IsPublished = true }));
            Assert.Equal(0, await TestData.Fresh<ProductCategory>(db).CountAsync(x => x.CategoryId == category.Id));
            Assert.True(await TestData.Fresh<Product>(db).Where(x => ids.Contains(x.Id)).AllAsync(x => x.IsPublished));
            Assert.False((await service.UpdateMany(new() { Ids = ids, AddCategoryId = -1 })).Success);
            Assert.False((await service.UpdateMany(new() { IsPublished = true })).Success);
        });
    }

    private sealed class HtmlPdf : IPdfConverter
    {
        public Task<byte[]> ConvertAsync(string html, System.Threading.CancellationToken cancellationToken = default) => Task.FromResult(System.Text.Encoding.UTF8.GetBytes(html));
    }

    [Fact]
    public async Task Invoices_are_printed_together()
    {
        await factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            var first = await BackOfficeOrderData.Order(db, customerName: "Khách một");
            var second = await BackOfficeOrderData.Order(db, customerName: "Khách hai");
            var orders = services.New<OrderAdminService>(new HtmlPdf());
            var pdf = await orders.RenderInvoices($"{second.Id}, {first.Id},{first.Id}", default);
            Assert.True(pdf.Success, pdf.Error);
            var html = System.Net.WebUtility.HtmlDecode(System.Text.Encoding.UTF8.GetString(pdf.Value));
            Assert.Equal(2, html.Split("<section>").Length - 1);
            Assert.True(html.IndexOf("Khách hai", StringComparison.Ordinal) < html.IndexOf("Khách một", StringComparison.Ordinal));
            Assert.False((await orders.RenderInvoices("", default)).Success);
            Assert.False((await orders.RenderInvoices("1,abc", default)).Success);
            Assert.False((await orders.RenderInvoices(string.Join(',', Enumerable.Range(1, 51)), default)).Success);
        });
    }
}
