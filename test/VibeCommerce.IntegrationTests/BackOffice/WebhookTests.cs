using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Text.Json.Nodes;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Module.Checkouts.Services;
using VibeCommerce.Module.Checkouts.ViewModels;
using VibeCommerce.Module.Core.BackOffice.Services;
using VibeCommerce.Module.Core.BackOffice.ViewModels;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Core.Services;
using VibeCommerce.Module.Inventory.Models;
using VibeCommerce.Module.Orders.BackOffice.Services;
using VibeCommerce.Module.Orders.BackOffice.ViewModels;
using VibeCommerce.Module.Orders.Models;
using VibeCommerce.Module.Orders.Services;
using VibeCommerce.Module.Shipments.Models;
using VibeCommerce.Module.Shipments.Services;
using Xunit;

namespace VibeCommerce.IntegrationTests.BackOffice;

/// <summary>Webhooks: what happens in the store reaches other software, signed, once it is saved and until it was received.</summary>
[Collection(PosCollection.Name)]
public class WebhookTests(PosApiFactory factory)
{
    /// <summary>The other software: a real HTTP server on this machine.</summary>
    private sealed class Receiver : IDisposable
    {
        private readonly HttpListener _listener = new();

        public string Url { get; }
        public int Answer { get; set; } = 200;
        public List<(string Body, System.Collections.Specialized.NameValueCollection Headers)> Received { get; } = [];

        public Receiver()
        {
            using (var free = new System.Net.Sockets.TcpListener(IPAddress.Loopback, 0))
            {
                free.Start();
                Url = $"http://localhost:{((IPEndPoint)free.LocalEndpoint).Port}/hook/";
            }

            _listener.Prefixes.Add(Url);
            _listener.Start();
            _ = Listen();
        }

        private async Task Listen()
        {
            while (_listener.IsListening)
            {
                HttpListenerContext context;
                try
                {
                    context = await _listener.GetContextAsync();
                }
                catch (Exception ex) when (ex is HttpListenerException or ObjectDisposedException)
                {
                    return;
                }

                using var reader = new StreamReader(context.Request.InputStream);
                Received.Add((await reader.ReadToEndAsync(), context.Request.Headers));
                context.Response.StatusCode = Answer;
                if (Answer is >= 300 and < 400)
                {
                    context.Response.RedirectLocation = Url;
                }

                await context.Response.OutputStream.WriteAsync("busy"u8.ToArray());
                context.Response.Close();
            }
        }

        public void Dispose() => _listener.Close();
    }

    private static async Task<(long Id, string Secret)> Webhook(WebhookAdminService service, string url, params string[] events)
    {
        var created = await service.Create(new WebhookForm { Name = TestData.Unique("hook"), Url = url, Events = events });
        Assert.True(created.Success, created.Error);
        return (created.Value.Id, created.Value.Secret);
    }

    private static async Task<List<WebhookDelivery>> Deliveries(VibeDbContext db, long webhookId) =>
        await TestData.Fresh<WebhookDelivery>(db).Where(x => x.WebhookId == webhookId).OrderBy(x => x.Id).ToListAsync();

    [Fact]
    public async Task An_order_and_its_shipment_are_announced_with_what_accounting_needs()
    {
        await factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            var service = services.New<WebhookAdminService>();
            var (all, _) = await Webhook(service, "https://erp.example.com/hook", WebhookEvents.All);
            var (customersOnly, _) = await Webhook(service, "https://crm.example.com/hook", WebhookEvents.CustomerRegistered);

            var warehouse = await db.Set<Warehouse>().OrderBy(x => x.Priority).ThenBy(x => x.Id).FirstAsync(x => x.IsActive && x.VendorId == null);
            var product = await TestData.Product(db, 10_000, trackStock: true);
            await TestData.Receive(services, warehouse.Id, product.Id, 5);
            var customer = await TestData.Customer(db, "Trần Thị Webhook");
            var checkout = await services.GetRequiredService<ICheckoutService>().Create(customer.Id, customer.Id, [new CartItemToCheckoutVm { ProductId = product.Id, Quantity = 2 }], null);
            var address = await TestData.SeededAddress(db);
            var order = (await services.GetRequiredService<IOrderService>().CreateOrder(checkout.Id, "CashOnDelivery", 0, null, address, address, OrderStatus.New,
                new OrderCreateOptions { InStoreShipping = true, AttachAffiliate = false })).Value;

            var created = JsonNode.Parse(Assert.Single(await Deliveries(db, all)).Payload);
            Assert.Equal("order.created", (string)created["event"]);
            var data = created["data"];
            Assert.Equal((order.Id, "New", "Online", "VND", 20_000m), ((long)data["id"], (string)data["status"], (string)data["channel"], (string)data["currency"], (decimal)data["totals"]["total"]));
            Assert.Equal((product.Id, product.Sku, 2, 10_000m), ((long)data["items"][0]["productId"], (string)data["items"][0]["sku"], (int)data["items"][0]["quantity"], (decimal)data["items"][0]["unitPrice"]));
            Assert.Equal(("Trần Thị Webhook", address.ContactName), ((string)data["customer"]["fullName"], (string)data["shippingAddress"]["contactName"]));

            // A change of status tells both statuses; the sub-order of a seller is not an order of its own.
            Assert.True((await services.New<OrderAdminService>().ChangeStatus(order.Id, new OrderStatusForm { StatusId = (int)OrderStatus.PaymentReceived })).Success);
            var updated = JsonNode.Parse((await Deliveries(db, all)).Last().Payload);
            Assert.Equal(("order.updated", "New", "PaymentReceived"), ((string)updated["event"], (string)updated["data"]["previousStatus"], (string)updated["data"]["status"]));
            var part = await BackOfficeOrderData.Order(db, 10_000, parentId: order.Id);
            var before = (await Deliveries(db, all)).Count;
            Assert.True((await services.New<OrderAdminService>().ChangeStatus(part.Id, new OrderStatusForm { StatusId = (int)OrderStatus.PaymentReceived })).Success);
            Assert.Equal(before, (await Deliveries(db, all)).Count);

            var shipment = new Shipment { OrderId = order.Id, WarehouseId = warehouse.Id, CarrierId = ShippingCarriers.Manual, TrackingNumber = "T1", CreatedById = TestData.AdminId };
            db.Add(shipment);
            await db.SaveChangesAsync();
            var tracking = services.GetRequiredService<IShipmentTrackingService>();
            await tracking.OnShipmentCreated(shipment.Id, TestData.AdminId);
            await tracking.Apply(shipment.Id, new CarrierUpdate { Status = ShipmentStatus.OutForDelivery }, ShipmentEventSource.Staff, TestData.AdminId);
            var shipments = (await Deliveries(db, all)).Where(x => x.Event.StartsWith("shipment.")).Select(x => JsonNode.Parse(x.Payload)).ToList();
            Assert.Equal(["shipment.created", "shipment.updated"], shipments.Select(x => (string)x["event"]));
            Assert.Equal(("OutForDelivery", "Pending", "T1"), ((string)shipments[1]["data"]["status"], (string)shipments[1]["data"]["previousStatus"], (string)shipments[1]["data"]["trackingNumber"]));

            Assert.Empty(await Deliveries(db, customersOnly));
            await service.Delete(all);
            await service.Delete(customersOnly);
            Assert.Empty(await Deliveries(db, all));
        });
    }

    [Fact]
    public async Task What_is_rolled_back_is_not_announced()
    {
        long id = 0;
        await factory.InScope(async services =>
        {
            (id, _) = await Webhook(services.New<WebhookAdminService>(), "https://erp.example.com/hook", WebhookEvents.StockLow);
            using var transaction = services.GetRequiredService<IRepository<Webhook>>().BeginTransaction();
            await services.GetRequiredService<IWebhookPublisher>().Publish(WebhookEvents.StockLow, () => Task.FromResult<object>(new { ProductId = 1 }));
        });
        await factory.InScope(async services =>
        {
            Assert.Empty(await Deliveries(services.GetRequiredService<VibeDbContext>(), id));
            await services.New<WebhookAdminService>().Delete(id);
        });
    }

    [Fact]
    public async Task A_delivery_is_signed_sent_once_and_tried_again_until_it_is_received()
    {
        using var receiver = new Receiver();
        long deliveryId = 0, webhookId = 0;
        string secret = null;
        await factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            (webhookId, secret) = await Webhook(services.New<WebhookAdminService>(), receiver.Url, WebhookEvents.StockLow);
            await services.GetRequiredService<IWebhookPublisher>().Publish(WebhookEvents.StockLow, () => Task.FromResult<object>(new { Name = "Áo dài" }));
            deliveryId = Assert.Single(await Deliveries(db, webhookId)).Id;
            Assert.Contains(deliveryId, await services.GetRequiredService<IWebhookSender>().Due(1000));
        });

        // Two processes at the same moment: one sends. The receiver is busy, so it is planned again.
        receiver.Answer = 503;
        var answers = await Task.WhenAll(Enumerable.Range(0, 2).Select(_ => factory.InScope(services => services.GetRequiredService<IWebhookSender>().Send(deliveryId))));
        Assert.Equal([null, false], answers.Order());
        await factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            var delivery = Assert.Single(await Deliveries(db, webhookId));
            Assert.Equal((WebhookDeliveryStatus.Pending, 1, 503, "busy"), (delivery.Status, delivery.Attempts, delivery.ResponseStatus, delivery.Error));
            Assert.InRange(delivery.NextAttemptOn - DateTimeOffset.UtcNow, TimeSpan.FromSeconds(50), TimeSpan.FromSeconds(61));
            Assert.Null(await services.GetRequiredService<IWebhookSender>().Send(deliveryId));
            Assert.Single(receiver.Received);

            // A redirect is not followed.
            var admin = services.New<WebhookAdminService>();
            receiver.Answer = 302;
            Assert.Equal((WebhookDeliveryStatus.Pending, 302), ((await admin.Resend(webhookId, deliveryId)).Value.Status, (await admin.GetDelivery(webhookId, deliveryId)).Delivery.ResponseStatus));
            Assert.Equal(2, receiver.Received.Count);

            receiver.Answer = 204;
            Assert.Equal((WebhookDeliveryStatus.Delivered, 3), (await admin.Resend(webhookId, deliveryId)).Value is var sent ? (sent.Status, sent.Attempts) : default);
            var (body, headers) = receiver.Received.Last();
            Assert.Equal("Áo dài", (string)JsonNode.Parse(body)["data"]["name"]);
            Assert.Equal((WebhookEvents.StockLow, delivery.EventId.ToString()), (headers[WebhookSignature.EventHeader], headers[WebhookSignature.IdHeader]));
            var time = long.Parse(headers[WebhookSignature.Header].Split(',')[0][2..]);
            Assert.Equal(WebhookSignature.Sign(secret, body, DateTimeOffset.FromUnixTimeSeconds(time)), headers[WebhookSignature.Header]);
            Assert.Single(receiver.Received.Select(x => JsonNode.Parse(x.Body)["id"].ToString()).Distinct());

            // The test button also works for a webhook that is switched off, and says what went wrong.
            Assert.True((await admin.Update(webhookId, new WebhookForm { Name = "x", Url = "http://169.254.169.254/latest", Events = [WebhookEvents.StockLow], IsActive = false })).Success);
            var refused = (await admin.Test(webhookId)).Value;
            Assert.Equal((WebhookEvents.Ping, WebhookDeliveryStatus.Failed, (int?)null, "This address cannot be used."), (refused.Event, refused.Status, refused.ResponseStatus, refused.Error));
        });
        await factory.InScope(services => services.New<WebhookAdminService>().Delete(webhookId));
    }

    [Fact]
    public async Task After_the_last_attempt_it_has_failed_and_staff_are_told()
    {
        using var receiver = new Receiver { Answer = 500 };
        await factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            var admin = services.New<WebhookAdminService>();
            var (webhookId, _) = await Webhook(admin, receiver.Url, WebhookEvents.StockLow);
            await services.GetRequiredService<IWebhookPublisher>().Publish(WebhookEvents.StockLow, () => Task.FromResult<object>(new { }));
            var id = Assert.Single(await Deliveries(db, webhookId)).Id;
            for (var i = 0; i < WebhookSender.Retries.Length; i++)
            {
                Assert.Equal(WebhookDeliveryStatus.Pending, (await admin.Resend(webhookId, id)).Value.Status);
            }

            Assert.Equal(WebhookDeliveryStatus.Failed, (await admin.Resend(webhookId, id)).Value.Status);
            Assert.DoesNotContain(id, await services.GetRequiredService<IWebhookSender>().Due(1000));
            Assert.True(await db.Set<StaffNotification>().AnyAsync(x => x.Kind == StaffNotificationKinds.WebhookFailed && x.EntityId == webhookId));
            Assert.Equal((1, WebhookDeliveryStatus.Failed), (await admin.Get(webhookId)) is var item ? (item.FailedCount, item.LastStatus) : default);
            await admin.Delete(webhookId);
        });
    }

    [Theory]
    [InlineData("ftp://example.com/x", WebhookAdminService.BadUrl)]
    [InlineData("/relative", WebhookAdminService.BadUrl)]
    [InlineData("https://user:pass@example.com", WebhookAdminService.BadUrl)]
    public async Task Only_full_http_addresses_are_taken(string url, string error) =>
        await factory.InScope(async services =>
            Assert.Equal(error, (await services.New<WebhookAdminService>().Create(new WebhookForm { Name = "x", Url = url, Events = [WebhookEvents.StockLow] })).Error));
}
