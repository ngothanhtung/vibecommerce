using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VibeCommerce.Infrastructure.Modules;
using VibeCommerce.IntegrationTests.BackOffice;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Core.Emails;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Inventory.Models;
using VibeCommerce.Module.Inventory.Services;
using VibeCommerce.Module.Orders.BackOffice.Services;
using VibeCommerce.Module.Orders.Models;
using VibeCommerce.Module.Orders.Services;
using VibeCommerce.Module.Payments.BackOffice.Services;
using VibeCommerce.Module.Payments.BackOffice.Services.Refunds;
using VibeCommerce.Module.Payments.BackOffice.ViewModels;
using VibeCommerce.Module.Payments.Models;
using VibeCommerce.Module.Pricing.Models;
using VibeCommerce.Module.Shipments.Models;
using VibeCommerce.Module.Shipments.Services;
using VibeCommerce.Module.WishList.FrontStore.Services;
using Xunit;

namespace VibeCommerce.IntegrationTests.Emails;

/// <summary>The emails that used to be sent directly (M16), the new ones about orders, and shared wish lists (M19).</summary>
[Collection(PosCollection.Name)]
public class ServiceEmailTests(PosApiFactory factory) : EmailTests(factory)
{
    private const string Shop = "https://shop.example.test";

    public override async Task InitializeAsync()
    {
        await base.InitializeAsync();
        await Set(("FrontStore:BaseUrl", Shop), ("Emails.QueuedTypes", ""));
    }

    /// <summary>Makes the store write one email of <paramref name="type"/>, and says to whom.</summary>
    private Task<string> Cause(string type) => Factory.InScope(async services =>
    {
        var db = services.GetRequiredService<VibeDbContext>();
        var user = await TestData.Customer(db);
        var affiliates = services.GetRequiredService<IAffiliateEmailService>();
        switch (type)
        {
            case EmailTypes.AccountInvitation:
                await services.GetRequiredService<IAccountEmails>().SendInvite(user, Shop + "/p");
                break;
            case EmailTypes.PasswordReset:
                await services.GetRequiredService<IAccountEmails>().SendPasswordReset(user, Shop + "/p");
                break;
            case EmailTypes.GiftCard:
                var card = new GiftCard { Amount = 50_000, RemainingAmount = 50_000, IsActivated = true, Code = TestData.Unique("CODE"), RecipientEmail = user.Email };
                db.Add(card);
                await db.SaveChangesAsync();
                Assert.True(await services.GetRequiredService<IGiftCardEmailService>().NotifyRecipient(card));
                break;
            case EmailTypes.ReturnRequest:
                await services.GetRequiredService<IReturnRequestService>().NotifyStatusChanged(new ReturnRequest { CustomerId = user.Id, Customer = user, OrderId = 1, CustomNumber = "R1", Quantity = 1 });
                break;
            case EmailTypes.BackInStock:
                var product = await TestData.Product(db, 45_000);
                await services.GetRequiredService<IStockSubscriptionService>().ProductBackInStockSubscribeAsync(product.Id, user.Email);
                await services.GetRequiredService<IStockSubscriptionService>().ProductBackInStockSendNotificationsAsync(product.Id);
                Assert.False(await db.Set<ProductBackInStockSubscription>().AnyAsync(x => x.ProductId == product.Id));
                break;
            case EmailTypes.StockAlert:
                await services.GetRequiredService<IEmailQueue>().Send(new EmailRequest
                {
                    Key = Guid.NewGuid().ToString(), Type = type, RecipientEmail = user.Email, BusinessType = "inventory",
                    Data = StockAlertEmailData.From([new LowStockItem(1, "Kho", 1, "Cà phê", "CF", 1, 0, 1, 5)], [])
                });
                break;
            default:
                var affiliate = new Affiliate { UserId = user.Id, Address = new Address { ContactName = "CTV", CountryId = "VN", StateOrProvinceId = 79 } };
                db.Add(affiliate);
                await db.SaveChangesAsync();
                var payout = new AffiliatePayout { AffiliateId = affiliate.Id, Amount = 300_000, BankName = "VCB", AccountNumber = "1" };
                await (type switch
                {
                    EmailTypes.AffiliateApproved => affiliates.ApplicationApproved(affiliate),
                    EmailTypes.AffiliateRejected => affiliates.ApplicationRejected(affiliate),
                    EmailTypes.AffiliatePayoutPaid => affiliates.PayoutPaid(payout),
                    EmailTypes.AffiliatePayoutRejected => affiliates.PayoutRejected(payout),
                    _ => affiliates.TierUpgraded(affiliate.Id, new AffiliateTier { Name = "Vàng", Rate = 8 })
                });
                break;
        }

        return user.Email;
    });

    public static TheoryData<string> Movable => new(EmailTypes.Movable);

    /// <summary>M16</summary>
    [Theory]
    [MemberData(nameof(Movable))]
    public async Task A_kind_of_email_moves_to_the_queue_and_back_without_a_copy_or_a_loss(string type)
    {
        // Still sent directly: gone at once, no job.
        var direct = await Cause(type);
        Assert.Single(Smtp.To(direct));
        Assert.Empty(await Jobs(type));

        // Moved: written, and sent by the worker only.
        await Set(("Emails.QueuedTypes", type));
        var queued = await Cause(type);
        Assert.Empty(Smtp.To(queued));
        var job = Assert.Single(await Jobs(type));

        // Back again while that one still waits: both arrive once.
        await Set(("Emails.QueuedTypes", ""));
        var back = await Cause(type);
        Assert.Single(Smtp.To(back));
        await Run();
        await Run();
        Assert.Equal(EmailJobStatus.Accepted, (await Job(job.Id)).Status);
        Assert.Equal([1, 1, 1], new[] { direct, queued, back }.Select(x => Smtp.To(x).Count()));
        Assert.All(Smtp.Received, x => Assert.False(string.IsNullOrWhiteSpace(x.Subject) || string.IsNullOrWhiteSpace(x.TextBody) || string.IsNullOrWhiteSpace(x.HtmlBody)));
        // Ordering works all along, with its email in the queue.
        await Factory.InScope(services => PlaceOrder(services));
        Assert.Single(await Jobs(EmailTypes.OrderPlaced));
    }

    [Fact]
    public async Task A_mail_server_that_is_down_fails_neither_way()
    {
        await Set(("SmtpPort", "1"));
        foreach (var queued in new[] { "", EmailTypes.ReturnRequest })
        {
            await Set(("Emails.QueuedTypes", queued));
            await Cause(EmailTypes.ReturnRequest);
        }

        var job = Assert.Single(await Jobs(EmailTypes.ReturnRequest));
        await Run();
        Assert.Equal(EmailJobStatus.Retrying, (await Job(job.Id)).Status);
    }

    [Fact]
    public async Task The_code_of_a_gift_card_is_read_when_the_email_is_sent()
    {
        await Set(("Emails.QueuedTypes", EmailTypes.GiftCard));
        var email = await Cause(EmailTypes.GiftCard);
        var job = Assert.Single(await Jobs(EmailTypes.GiftCard));
        await Db(db => db.Set<GiftCard>().Where(x => x.Id == job.BusinessId).ExecuteUpdateAsync(s => s.SetProperty(x => x.IsActivated, false)));
        await Run();
        Assert.Empty(Smtp.To(email));
        Assert.Equal((EmailJobStatus.Expired, "gift-card-inactive"), ((await Job(job.Id)).Status, (await Job(job.Id)).LastErrorCode));
    }

    [Fact]
    public async Task A_refund_is_told_once_it_succeeded()
    {
        await Set(("Emails.Enabled.REFUND_SUCCEEDED", "true"));
        await Factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            var order = await BackOfficeOrderData.Order(db, 100_000, "BankTransfer", OrderStatus.PaymentReceived);
            var payment = new Payment { OrderId = order.Id, Amount = 100_000, PaymentMethod = "BankTransfer", GatewayTransactionId = "t", Status = PaymentStatus.Succeeded };
            db.Add(payment);
            await db.SaveChangesAsync();
            var service = services.New<RefundAdminService>(Array.Empty<IRefundGateway>(), services.New<OrderAdminService>());
            var form = new RefundForm { PaymentId = payment.Id, Amount = 30_000, Reason = RefundReasons.CustomerRequest, RequestKey = Guid.NewGuid().ToString(), IsManual = true };
            Assert.True((await service.Create(order.Id, form)).Success);
            Assert.True((await service.Create(order.Id, form)).Success);
            var job = Assert.Single(await Jobs(EmailTypes.RefundSucceeded));
            Assert.Equal((order.Id, 30_000m), (job.BusinessId.Value, Payload<Module.Orders.Emails.OrderNoticeData>(job).Amount));
        });
        await Run();
        Assert.Contains("30.000", Assert.Single(Smtp.Received).TextBody);
    }

    [Fact]
    public async Task A_parcel_on_its_way_is_told_once_with_its_link()
    {
        await Set(("Emails.Enabled.SHIPMENT_DISPATCHED", "true"));
        await Factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            var order = await BackOfficeOrderData.Order(db);
            var warehouse = await TestData.Warehouse(db);
            var shipment = new Shipment { OrderId = order.Id, WarehouseId = warehouse.Id, CreatedById = TestData.AdminId, TrackingNumber = "TN1", TrackingUrl = "https://track.example.test/TN1" };
            db.Add(shipment);
            await db.SaveChangesAsync();
            var tracking = services.GetRequiredService<IShipmentTrackingService>();
            foreach (var status in new[] { ShipmentStatus.PickingUp, ShipmentStatus.InTransit, ShipmentStatus.OutForDelivery, ShipmentStatus.Delivered })
            {
                Assert.True((await tracking.Apply(shipment.Id, new CarrierUpdate { Status = status }, ShipmentEventSource.Staff, TestData.AdminId)).Success);
            }

            var job = Assert.Single(await Jobs(EmailTypes.ShipmentDispatched));
            Assert.Equal(("shipment", shipment.Id), (job.BusinessType, job.BusinessId.Value));
        });
        await Run();
        Assert.Contains("https://track.example.test/TN1", Assert.Single(Smtp.Received).HtmlBody);
    }

    /// <summary>M19; who is not signed in never gets here ([Authorize] on the page).</summary>
    [Fact]
    public async Task A_wish_list_is_shared_five_times_a_day_at_most()
    {
        var user = await Db(db => TestData.Customer(db, "Lan <i>Anh</i>"));
        Task<Infrastructure.Result> Share(string email) => Factory.InScope(services => services.New<WishListService>().Share(user, email, "Xem giúp mình <script>", Shop + "/wishlist/"));

        var results = await Task.WhenAll(Enumerable.Range(0, 8).Select(i => Share($"friend{i}@example.test")));
        Assert.Equal(5, results.Count(x => x.Success));
        Assert.All(results.Where(x => !x.Success), x => Assert.Equal(IWishListService.TooManyShares, x.Error));
        Assert.Equal(5, (await Jobs(EmailTypes.WishListShare)).Count);
        Assert.All(await Jobs(EmailTypes.WishListShare), x => Assert.DoesNotContain("@", x.Payload));

        await Run();
        Assert.Equal(5, Smtp.Received.Count);
        var html = Smtp.Received.First().HtmlBody;
        Assert.Contains(Shop + "/wishlist/", html);
        Assert.Contains(user.Email, html);
        Assert.DoesNotContain("<script>", html);
        Assert.DoesNotContain("<i>", html);

        await Db(db => db.Set<EmailJob>().Where(x => x.BusinessId == user.Id).ExecuteUpdateAsync(s => s.SetProperty(x => x.CreatedOn, DateTimeOffset.UtcNow.AddHours(-25))));
        Assert.Equal(IWishListService.ShareFailed, (await Share("not an address")).Error);
        Assert.True((await Share("friend@example.test")).Success);
    }
}
