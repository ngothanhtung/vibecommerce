using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VibeCommerce.Module.Catalog.Models;
using VibeCommerce.Module.Checkouts.Services;
using VibeCommerce.Module.Checkouts.ViewModels;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Inventory.Models;
using VibeCommerce.Module.Orders.BackOffice.Services;
using VibeCommerce.Module.Orders.BackOffice.ViewModels;
using VibeCommerce.Module.Orders.Models;
using VibeCommerce.Module.Orders.Services;
using VibeCommerce.Module.Payments.Models;
using VibeCommerce.Module.Pricing.Models;
using VibeCommerce.Module.Pricing.Services;
using Xunit;

namespace VibeCommerce.IntegrationTests.BackOffice;

/// <summary>Changing the products of an order that was already placed: money, stock, points and commission follow.</summary>
[Collection(PosCollection.Name)]
public class OrderEditTests(PosApiFactory factory)
{
    private static readonly OrderCreateOptions Options = new() { InStoreShipping = true, AttachAffiliate = false };

    private sealed record Placed(Order Order, Product[] Products);

    /// <summary>An online order of 2 × the first product and 1 × the second one; the third product is not in it.</summary>
    private static async Task<Placed> Place(IServiceProvider services, int stock = 10)
    {
        var db = services.GetRequiredService<VibeDbContext>();
        var warehouse = await db.Set<Warehouse>().OrderBy(x => x.Priority).ThenBy(x => x.Id).FirstAsync(x => x.IsActive && x.VendorId == null);
        var products = new List<Product>();
        foreach (var price in new[] { 100_000m, 50_000m, 30_000m })
        {
            var product = await TestData.Product(db, price, trackStock: true);
            await TestData.Receive(services, warehouse.Id, product.Id, stock);
            products.Add(product);
        }

        var customer = await TestData.Customer(db);
        db.Add(new UserRole { UserId = customer.Id, RoleId = 2 });
        await db.SaveChangesAsync();
        var checkout = await services.GetRequiredService<ICheckoutService>().Create(customer.Id, TestData.AdminId,
            [new CartItemToCheckoutVm { ProductId = products[0].Id, Quantity = 2 }, new CartItemToCheckoutVm { ProductId = products[1].Id, Quantity = 1 }], null);
        var address = await TestData.SeededAddress(db);
        var order = await services.GetRequiredService<IOrderService>().CreateOrder(checkout.Id, "CashOnDelivery", 0, null, address, address, OrderStatus.New, Options);
        Assert.True(order.Success, order.Error);
        Assert.Equal(250_000, order.Value.OrderTotal);
        return new Placed(order.Value, [.. products]);
    }

    private static async Task<int> Held(VibeDbContext db, long productId) =>
        await TestData.Fresh<Stock>(db).Where(x => x.ProductId == productId).SumAsync(x => x.ReservedQuantity);

    private static OrderLinesForm Form(OrderLinesEditor editor, params (long? Id, long ProductId, int Quantity)[] lines) =>
        new() { Version = editor.Version, Lines = [.. lines.Select(x => new OrderLineForm { Id = x.Id, ProductId = x.ProductId, Quantity = x.Quantity })] };

    [Fact]
    public async Task Lines_are_changed_removed_and_added_and_the_stock_follows()
    {
        await factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            var (order, products) = await Place(services);
            var edit = services.New<OrderEditService>();
            var editor = (await edit.Get(order.Id)).Value;
            Assert.Null(editor.Problem);
            Assert.Equal((2, 250_000m, 250_000m), (editor.Lines.Count, editor.Totals.Total, editor.Totals.OldTotal));

            // 2 → 5 of the first, the second one goes, 3 of the third one come in.
            var form = Form(editor, (editor.Lines[0].Id, products[0].Id, 5), (null, products[2].Id, 3));
            form.ShippingFee = 20_000;
            form.Note = "Khách gọi lại";
            var preview = (await edit.Preview(order.Id, form)).Value;
            Assert.Equal((610_000m, 250_000m), (preview.Totals.Total, preview.Totals.OldTotal));
            // A preview changes nothing.
            Assert.Equal(2, await Held(db, products[0].Id));

            var saved = await edit.Save(order.Id, form);
            Assert.True(saved.Success, saved.Error);

            var fresh = await TestData.Fresh<Order>(db).Include(x => x.OrderItems).SingleAsync(x => x.Id == order.Id);
            Assert.Equal((610_000m, 590_000m, 20_000m, OrderStatus.New), (fresh.OrderTotal, fresh.SubTotal, fresh.ShippingFeeAmount, fresh.OrderStatus));
            Assert.Equal([(products[0].Id, 5), (products[2].Id, 3)], fresh.OrderItems.OrderBy(x => x.Id).Select(x => (x.ProductId, x.Quantity)));
            Assert.Equal((5, 0, 3), (await Held(db, products[0].Id), await Held(db, products[1].Id), await Held(db, products[2].Id)));
            Assert.Equal([5, 10, 7], await TestData.Fresh<Product>(db).Where(x => products.Select(p => p.Id).Contains(x.Id)).OrderBy(x => x.Id).Select(x => x.StockQuantity).ToListAsync());

            var history = await TestData.Fresh<OrderHistory>(db).Where(x => x.OrderId == order.Id).OrderByDescending(x => x.Id).FirstAsync();
            Assert.Equal((OrderStatus.New, OrderStatus.New), (history.OldStatus, history.NewStatus));
            foreach (var part in new[] { "Khách gọi lại", $"{products[0].Name}: 2 → 5", $"bỏ {products[1].Name} × 1", $"thêm {products[2].Name} × 3" })
            {
                Assert.Contains(part, history.Note);
            }

            // Canceling afterwards gives everything back: the reservations still match the order.
            Assert.True((await services.GetRequiredService<IOrderStockService>().Release(order.Id, null, null)).Success);
            Assert.Equal((0, 0), (await Held(db, products[0].Id), await Held(db, products[2].Id)));
        });
    }

    [Fact]
    public async Task Nothing_changes_when_the_stock_is_short()
    {
        long orderId = 0;
        Product[] products = null;
        await factory.InScope(async services =>
        {
            (var order, products) = await Place(services, stock: 4);
            orderId = order.Id;
            var edit = services.New<OrderEditService>();
            var editor = (await edit.Get(orderId)).Value;
            var result = await edit.Save(orderId, Form(editor, (editor.Lines[0].Id, products[0].Id, 5), (null, products[2].Id, 1)));
            Assert.False(result.Success);
            Assert.Contains(products[0].Name, result.Error);
        });
        await factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            var order = await TestData.Fresh<Order>(db).Include(x => x.OrderItems).SingleAsync(x => x.Id == orderId);
            Assert.Equal((250_000m, 2), (order.OrderTotal, order.OrderItems.Count));
            Assert.Equal((2, 1, 0), (await Held(db, products[0].Id), await Held(db, products[1].Id), await Held(db, products[2].Id)));
        });
    }

    [Fact]
    public async Task Discounts_shrink_with_the_goods_and_never_grow_by_themselves()
    {
        await factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            var (order, products) = await Place(services);
            // 10,000 off the first line, 24,000 (10 %) off the order.
            order.OrderItems.Single(x => x.ProductId == products[0].Id).DiscountAmount = 10_000;
            order.DiscountAmount = 34_000;
            order.OrderTotal = 216_000;
            await db.SaveChangesAsync();
            var edit = services.New<OrderEditService>();
            var editor = (await edit.Get(order.Id)).Value;
            Assert.Equal((10_000m, 24_000m, 216_000m), (editor.Totals.LineDiscount, editor.Totals.OrderDiscount, editor.Totals.Total));

            // Half of the first line, no second one: 95,000 of goods left out of 240,000.
            var less = (await edit.Preview(order.Id, Form(editor, (editor.Lines[0].Id, products[0].Id, 1)))).Value.Totals;
            Assert.Equal((5_000m, 9_500m, 85_500m), (less.LineDiscount, less.OrderDiscount, less.Total));

            var more = (await edit.Preview(order.Id, Form(editor, (editor.Lines[0].Id, products[0].Id, 4), (editor.Lines[1].Id, products[1].Id, 1)))).Value.Totals;
            Assert.Equal((20_000m, 24_000m, 406_000m), (more.LineDiscount, more.OrderDiscount, more.Total));

            var typed = Form(editor, (editor.Lines[0].Id, products[0].Id, 2), (editor.Lines[1].Id, products[1].Id, 1));
            typed.OrderDiscount = 40_000;
            Assert.Equal(200_000, (await edit.Preview(order.Id, typed)).Value.Totals.Total);
            typed.OrderDiscount = 400_000;
            Assert.Equal("The discount is larger than the goods.", (await edit.Preview(order.Id, typed)).Error);
            typed.OrderDiscount = -1;
            Assert.Equal("Amounts cannot be negative.", (await edit.Preview(order.Id, typed)).Error);
        });
    }

    [Fact]
    public async Task What_was_paid_with_points_and_cards_sets_the_lowest_total()
    {
        await factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            var (order, products) = await Place(services);
            order.RedeemedRewardPointsAmount = 60_000;
            order.GiftCardAmount = 50_000;
            order.OrderTotal = 140_000;
            await db.SaveChangesAsync();
            var edit = services.New<OrderEditService>();
            var editor = (await edit.Get(order.Id)).Value;
            Assert.Equal(40_000, (await edit.Preview(order.Id, Form(editor, (editor.Lines[0].Id, products[0].Id, 1), (editor.Lines[1].Id, products[1].Id, 1)))).Value.Totals.Total);
            Assert.StartsWith("The new total is below", (await edit.Preview(order.Id, Form(editor, (editor.Lines[1].Id, products[1].Id, 1)))).Error);
        });
    }

    [Fact]
    public async Task Points_earned_follow_the_new_total()
    {
        await factory.InScope(async services =>
        {
            var points = services.GetRequiredService<IRewardPointsService>();
            var db = services.GetRequiredService<VibeDbContext>();
            var (order, products) = await Place(services);
            var rate = points.Settings;
            await points.Add(order.CustomerId, rate.PointsForPurchase(250_000) is > 0 and var p ? p : 25, RewardPointsType.Purchase, 0, true, order.Id);
            var edit = services.New<OrderEditService>();
            var editor = (await edit.Get(order.Id)).Value;
            Assert.True((await edit.Save(order.Id, Form(editor, (editor.Lines[0].Id, products[0].Id, 4), (editor.Lines[1].Id, products[1].Id, 1)))).Success);
            Assert.Equal(rate.PointsForPurchase(450_000), (await points.ForOrder(order.Id)).Earned);
            Assert.Equal(rate.PointsForPurchase(450_000), (await points.GetBalance(order.CustomerId)).Balance);
        });
    }

    [Fact]
    public async Task Orders_on_their_way_paid_right_now_or_changed_elsewhere_are_refused()
    {
        await factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            var (order, products) = await Place(services);
            var edit = services.New<OrderEditService>();
            var editor = (await edit.Get(order.Id)).Value;
            var form = Form(editor, (editor.Lines[0].Id, products[0].Id, 3), (editor.Lines[1].Id, products[1].Id, 1));

            var unchanged = Form(editor, (editor.Lines[0].Id, products[0].Id, 2), (editor.Lines[1].Id, products[1].Id, 1));
            Assert.Equal("Nothing has changed.", (await edit.Save(order.Id, unchanged)).Error);
            Assert.StartsWith("An order needs at least one item", (await edit.Preview(order.Id, Form(editor))).Error);
            Assert.StartsWith("The product is already in the order", (await edit.Preview(order.Id, Form(editor, (editor.Lines[0].Id, products[0].Id, 1), (null, products[0].Id, 1)))).Error);
            products[2].IsPublished = false;
            await db.SaveChangesAsync();
            Assert.StartsWith("One of the products is no longer on sale", (await edit.Preview(order.Id, Form(editor, (null, products[2].Id, 1)))).Error);

            foreach (var (status, error) in new[]
            {
                (OrderStatus.PendingPayment, "The customer is paying for this order"), (OrderStatus.Shipping, "The order has been shipped or closed"), (OrderStatus.Complete, "The order has been shipped or closed"), (OrderStatus.Canceled, "The order has been shipped or closed")
            })
            {
                await db.Set<Order>().Where(x => x.Id == order.Id).ExecuteUpdateAsync(s => s.SetProperty(x => x.OrderStatus, status));
                Assert.StartsWith(error, (await edit.Get(order.Id)).Value.Problem);
                Assert.StartsWith(error, (await edit.Preview(order.Id, form)).Error);
            }

            await db.Set<Order>().Where(x => x.Id == order.Id).ExecuteUpdateAsync(s => s.SetProperty(x => x.OrderStatus, OrderStatus.New).SetProperty(x => x.LatestUpdatedOn, DateTimeOffset.UtcNow.AddMinutes(1)));
        });
        // Another person's change since the form was opened (a new request: nothing tracked from before).
        await factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            var (order, products) = await Place(services);
            var editor = (await services.New<OrderEditService>().Get(order.Id)).Value;
            await db.Set<Order>().Where(x => x.Id == order.Id).ExecuteUpdateAsync(s => s.SetProperty(x => x.LatestUpdatedOn, DateTimeOffset.UtcNow.AddMinutes(1)));
            var result = await services.New<OrderEditService>().Save(order.Id, Form(editor, (editor.Lines[0].Id, products[0].Id, 3)));
            Assert.StartsWith("The order was just changed elsewhere", result.Error);
        });
    }

    [Fact]
    public async Task The_difference_to_what_was_paid_is_shown()
    {
        await factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            var (order, products) = await Place(services);
            db.Add(new Payment { OrderId = order.Id, Amount = 250_000, PaymentMethod = "Stripe", Status = PaymentStatus.Succeeded });
            order.OrderStatus = OrderStatus.PaymentReceived;
            await db.SaveChangesAsync();
            var edit = services.New<OrderEditService>();
            var editor = (await edit.Get(order.Id)).Value;
            var totals = (await edit.Preview(order.Id, Form(editor, (editor.Lines[0].Id, products[0].Id, 1)))).Value.Totals;
            Assert.Equal((100_000m, 250_000m), (totals.Total, totals.Paid));
        });
    }

    [Fact]
    public async Task The_affiliates_commission_follows_the_lines()
    {
        await factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            var (order, products) = await Place(services);
            var affiliate = new Affiliate { Address = new Address { ContactName = "CTV", CountryId = "VN", StateOrProvinceId = 79, AddressLine1 = "1" }, Status = AffiliateStatus.Active, CommissionRate = 10, FriendlyUrlName = TestData.Unique("aff") };
            db.Add(affiliate);
            await db.SaveChangesAsync();
            order.AffiliateId = affiliate.Id;
            await db.SaveChangesAsync();
            var commissions = services.GetRequiredService<IAffiliateCommissionService>();
            await commissions.SyncOrder(order.Id, orderPlaced: true);
            Assert.Equal(25_000, (await TestData.Fresh<AffiliateCommission>(db).SingleAsync(x => x.OrderId == order.Id)).Amount);

            var edit = services.New<OrderEditService>();
            var editor = (await edit.Get(order.Id)).Value;
            Assert.True((await edit.Save(order.Id, Form(editor, (editor.Lines[0].Id, products[0].Id, 1), (null, products[2].Id, 2)))).Success);
            var commission = await TestData.Fresh<AffiliateCommission>(db).Include(x => x.Items).SingleAsync(x => x.OrderId == order.Id);
            Assert.Equal((160_000m, 16_000m), (commission.BaseAmount, commission.Amount));
            Assert.Equal([(products[0].Id, 1), (products[2].Id, 2)], commission.Items.OrderBy(x => x.ProductId).Select(x => (x.ProductId, x.Quantity)));
        });
    }
}
