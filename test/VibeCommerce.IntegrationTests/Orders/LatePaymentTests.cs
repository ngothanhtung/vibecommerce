using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using VibeCommerce.Infrastructure.Json;
using VibeCommerce.IntegrationTests.BackOffice;
using VibeCommerce.Module.Checkouts.Services;
using VibeCommerce.Module.Checkouts.ViewModels;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Core.Emails;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Core.Services;
using VibeCommerce.Module.Inventory.Models;
using VibeCommerce.Module.Orders.Models;
using VibeCommerce.Module.Orders.Services;
using VibeCommerce.Module.PaymentMomo.FrontStore.Services;
using VibeCommerce.Module.PaymentMomo.FrontStore;
using VibeCommerce.Module.PaymentMomo.Models;
using VibeCommerce.Module.PaymentMomo.ViewModels;
using VibeCommerce.Module.Payments.FrontStore.Services;
using VibeCommerce.Module.Payments.Models;
using Xunit;

namespace VibeCommerce.IntegrationTests.Orders;

/// <summary>Unpaid orders are canceled after a while, and the money of a shopper who pays later is never lost. MoMo's signed answers are made here.</summary>
[Collection(PosCollection.Name)]
public class LatePaymentTests(PosApiFactory factory)
{
    private const decimal Price = 120_000;

    /// <summary>An order of two units waiting for its payment since <paramref name="minutes"/>, its stock held.</summary>
    private async Task<(long OrderId, long ProductId)> Unpaid(int minutes, OrderStatus status = OrderStatus.PendingPayment) => await factory.InScope(async services =>
    {
        var db = services.GetRequiredService<VibeDbContext>();
        var customer = await TestData.Customer(db);
        var product = await TestData.Product(db, Price, trackStock: true);
        var warehouse = await TestData.Warehouse(db);
        await TestData.Receive(services, warehouse.Id, product.Id, 5);
        var checkout = await services.GetRequiredService<ICheckoutService>()
            .Create(customer.Id, customer.Id, [new CartItemToCheckoutVm { ProductId = product.Id, Quantity = 2 }], null);
        var address = await TestData.SeededAddress(db);
        var order = await services.GetRequiredService<IOrderService>().CreateOrder(checkout.Id, "MomoPayment", 0, null, address, address, status,
            new OrderCreateOptions { InStoreShipping = true, AttachAffiliate = false, StockWarehouseId = warehouse.Id });
        Assert.True(order.Success, order.Error);
        await Age(db, order.Value.Id, minutes);
        return (order.Value.Id, product.Id);
    });

    private static Task Age(VibeDbContext db, long orderId, int minutes)
    {
        var since = DateTimeOffset.UtcNow.AddMinutes(-minutes);
        return db.Set<Order>().Where(x => x.Id == orderId).ExecuteUpdateAsync(s => s.SetProperty(x => x.LatestUpdatedOn, since));
    }

    private Task CancelUnpaid(int? minutes = null)
    {
        var settings = minutes == null ? [] : new Dictionary<string, string> { [OrderCancellationBackgroundService.PendingMinutesSetting] = minutes.Value.ToString(CultureInfo.InvariantCulture) };
        return new OrderCancellationBackgroundService(factory.Services.GetRequiredService<IServiceScopeFactory>(),
            new ConfigurationBuilder().AddInMemoryCollection(settings).Build(), NullLogger<OrderCancellationBackgroundService>.Instance).CancelUnpaid(default);
    }

    /// <summary>MoMo's notification, signed with the store's keys.</summary>
    private Task<bool> Notify(long orderId, string transaction, string resultCode = "0") => factory.InScope(async services =>
    {
        var (gateway, data) = await Answer(services, orderId, transaction, resultCode);
        return await gateway.Notify(data);
    });

    private Task<PaymentOutcome> Confirm(long orderId, string transaction) => factory.InScope(async services =>
    {
        var (gateway, data) = await Answer(services, orderId, transaction, "0");
        var customerId = await TestData.Fresh<Order>(services.GetRequiredService<VibeDbContext>()).Where(x => x.Id == orderId).Select(x => x.CustomerId).SingleAsync();
        var result = await gateway.Confirm(customerId, data);
        Assert.True(result.Success, result.Error);
        return result.Value;
    });

    private static async Task<(MomoPaymentGateway Gateway, Dictionary<string, string> Data)> Answer(IServiceProvider services, long orderId, string transaction, string resultCode)
    {
        var db = services.GetRequiredService<VibeDbContext>();
        var json = await db.Set<PaymentProvider>().Where(x => x.Id == PaymentProviderHelper.MomoPaymentProviderId).Select(x => x.AdditionalSettings).SingleAsync();
        var keys = VibeJson.Deserialize<MomoPaymentConfigForm>(json);
        var total = await db.Set<Order>().Where(x => x.Id == orderId).Select(x => x.OrderTotal).SingleAsync();
        var data = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            ["amount"] = decimal.ToInt64(total).ToString(CultureInfo.InvariantCulture), ["extraData"] = "", ["message"] = "ok", ["orderId"] = $"{orderId}-1", ["orderInfo"] = "o",
            ["orderType"] = "momo_wallet", ["partnerCode"] = "P", ["payType"] = "qr", ["requestId"] = "r", ["responseTime"] = "1", ["resultCode"] = resultCode, ["transId"] = transaction
        };
        var raw = $"accessKey={keys.AccessKey}&" + string.Join("&", data.OrderBy(x => x.Key, StringComparer.Ordinal).Select(x => $"{x.Key}={x.Value}"));
        data["signature"] = MomoSecurityHelper.HashSHA256(raw, keys.SecretKey);
        return (services.New<MomoPaymentGateway>(services.New<PaymentGatewayServices>(), NullLogger<MomoPaymentGateway>.Instance), data);
    }

    private Task<(OrderStatus Status, int Payments, int Alerts, int Available)> State(long orderId, long productId) => factory.InScope(async services =>
    {
        var db = services.GetRequiredService<VibeDbContext>();
        return ((await TestData.Find<Order>(db, orderId)).OrderStatus,
            await db.Set<Payment>().CountAsync(x => x.OrderId == orderId && x.Status == PaymentStatus.Succeeded && x.Amount == Price * 2),
            await db.Set<StaffNotification>().CountAsync(x => x.Kind == StaffNotificationKinds.LatePayment && x.EntityId == orderId),
            await db.Set<Stock>().Where(x => x.ProductId == productId).SumAsync(x => x.Quantity - x.ReservedQuantity));
    });

    [Fact]
    public async Task An_order_waits_for_its_payment_as_long_as_the_setting_says()
    {
        var (orderId, productId) = await Unpaid(minutes: 30);
        await CancelUnpaid();
        Assert.Equal((OrderStatus.PendingPayment, 0, 0, 3), await State(orderId, productId));
        await CancelUnpaid(minutes: 0);
        Assert.Equal(OrderStatus.PendingPayment, (await State(orderId, productId)).Status);
        await CancelUnpaid(minutes: 20);
        Assert.Equal((OrderStatus.Canceled, 0, 0, 5), await State(orderId, productId));
    }

    [Fact]
    public async Task Money_for_an_order_canceled_meanwhile_is_recorded_once_and_shown_to_staff()
    {
        var (orderId, productId) = await Unpaid(minutes: 200);
        await CancelUnpaid();
        Assert.True(await Notify(orderId, "T1"));
        Assert.True(await Notify(orderId, "T1"));
        Assert.Equal(PaymentOutcomeStatus.Late, (await Confirm(orderId, "T1")).Status);
        // The stock was given back: staff decide whether the order can still be delivered.
        Assert.Equal((OrderStatus.Canceled, 1, 1, 5), await State(orderId, productId));
    }

    [Fact]
    public async Task A_canceled_order_without_money_is_not_shown_as_paid()
    {
        var (orderId, productId) = await Unpaid(minutes: 200);
        await CancelUnpaid();
        Assert.True(await Notify(orderId, "T1", resultCode: "1006"));
        Assert.Equal((OrderStatus.Canceled, 0, 0, 5), await State(orderId, productId));
    }

    [Fact]
    public async Task Money_that_comes_in_after_a_failure_pays_the_order()
    {
        var (orderId, productId) = await Unpaid(minutes: 0);
        Assert.True(await Notify(orderId, "T1", resultCode: "1006"));
        Assert.Equal(OrderStatus.PaymentFailed, (await State(orderId, productId)).Status);
        Assert.Equal(PaymentOutcomeStatus.Paid, (await Confirm(orderId, "T2")).Status);
        Assert.Equal((OrderStatus.PaymentReceived, 1, 0, 3), await State(orderId, productId));
    }

    [Fact]
    public async Task The_return_page_the_notification_and_the_cancellation_at_the_same_moment_keep_one_payment()
    {
        for (var round = 0; round < 5; round++)
        {
            var (orderId, productId) = await Unpaid(minutes: 200);
            await Task.WhenAll(Task.Run(() => Notify(orderId, "T1")), Task.Run(() => Confirm(orderId, "T1")), Task.Run(() => CancelUnpaid()), Task.Run(() => Notify(orderId, "T1")));
            var state = await State(orderId, productId);
            Assert.Contains(state, new[] { (OrderStatus.PaymentReceived, 1, 0, 3), (OrderStatus.Canceled, 1, 1, 5) });
        }
    }

    /// <summary>M04: the customer is told about a payment once, however many messages bring it.</summary>
    [Fact]
    public async Task The_return_page_and_the_notification_together_write_one_email_about_the_payment()
    {
        const string Setting = "Emails.Enabled.PAYMENT_SUCCEEDED";
        await Enable("true");
        try
        {
            for (var round = 0; round < 5; round++)
            {
                var (orderId, productId) = await Unpaid(minutes: 0);
                await Task.WhenAll(Task.Run(() => Notify(orderId, "T1")), Task.Run(() => Confirm(orderId, "T1")), Task.Run(() => Notify(orderId, "T1")));
                Assert.Equal((OrderStatus.PaymentReceived, 1, 0, 3), await State(orderId, productId));
                await factory.InScope(async services =>
                {
                    var db = services.GetRequiredService<VibeDbContext>();
                    var payment = await db.Set<Payment>().SingleAsync(x => x.OrderId == orderId && x.Status == PaymentStatus.Succeeded);
                    var job = await db.Set<EmailJob>().SingleAsync(x => x.Type == EmailTypes.PaymentSucceeded && x.BusinessId == orderId);
                    Assert.Equal($"payment:{payment.Id}:succeeded:customer", job.IdempotencyKey);
                });
            }
        }
        finally
        {
            await Enable(null);
        }

        Task Enable(string value) => factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            await db.Set<AppSetting>().Where(x => x.Id == Setting).ExecuteDeleteAsync();
            if (value != null)
            {
                db.Add(new AppSetting(Setting) { Module = "Core", Value = value });
                await db.SaveChangesAsync();
            }

            ((IConfigurationRoot)services.GetRequiredService<IConfiguration>()).Reload();
        });
    }
}
