using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Orders.BackOffice.Services;
using VibeCommerce.Module.Orders.Models;
using VibeCommerce.Module.Payments.BackOffice.Services;
using VibeCommerce.Module.Payments.BackOffice.Services.Refunds;
using VibeCommerce.Module.Payments.BackOffice.ViewModels;
using VibeCommerce.Module.Payments.Models;
using Xunit;

namespace VibeCommerce.IntegrationTests.BackOffice;

/// <summary>Money given back: never more than was paid, never twice, and never forgotten when the gateway's answer is lost.</summary>
[Collection(PosCollection.Name)]
public class RefundTests(PosApiFactory factory)
{
    private sealed class FakeGateway : IRefundGateway
    {
        public RefundAnswer Answer { get; set; } = new(RefundOutcome.Succeeded, "re_1");
        public RefundAnswer Lookup { get; set; } = new(RefundOutcome.NotFound);
        public bool Throws { get; set; }
        public int Sent;
        public List<(decimal Before, decimal Amount)> Quotes { get; } = [];

        public string PaymentMethod => "Stripe";
        public Task<bool> IsConfigured() => Task.FromResult(true);

        public Task<RefundQuote> Quote(Payment payment, decimal alreadyRefunded, decimal amount, CancellationToken cancellationToken)
        {
            lock (Quotes)
            {
                Quotes.Add((alreadyRefunded, amount));
            }

            return Task.FromResult(new RefundQuote(amount.ToString("0"), "VND"));
        }

        public async Task<RefundAnswer> Send(Payment payment, PaymentRefund refund, CancellationToken cancellationToken)
        {
            Interlocked.Increment(ref Sent);
            await Task.Delay(20, cancellationToken);
            return Throws ? throw new InvalidOperationException("connection lost") : Answer;
        }

        public Task<RefundAnswer> Check(Payment payment, PaymentRefund refund, CancellationToken cancellationToken) => Task.FromResult(Lookup);
    }

    private static RefundAdminService Service(IServiceProvider services, FakeGateway gateway) =>
        services.New<RefundAdminService>(new IRefundGateway[] { gateway }, services.New<OrderAdminService>());

    private async Task<(long OrderId, long? PaymentId)> Order(decimal total, string method = "Stripe", OrderStatus status = OrderStatus.PaymentReceived, bool paid = true, long? parentId = null) =>
        await factory.InScope<(long, long?)>(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            var order = await BackOfficeOrderData.Order(db, total, method, status, parentId);
            if (!paid)
            {
                return (order.Id, null);
            }

            var payment = new Payment { OrderId = order.Id, Amount = total, PaymentMethod = method, GatewayTransactionId = "ch_" + order.Id, Status = PaymentStatus.Succeeded };
            db.Add(payment);
            await db.SaveChangesAsync();
            return (order.Id, payment.Id);
        });

    private static RefundForm Form(long? paymentId, decimal amount, string key = null, bool manual = false, bool setRefunded = false) => new()
    {
        PaymentId = paymentId,
        Amount = amount,
        Reason = RefundReasons.CustomerRequest,
        RequestKey = key ?? Guid.NewGuid().ToString(),
        IsManual = manual,
        SetOrderRefunded = setRefunded
    };

    private Task<T> Run<T>(FakeGateway gateway, Func<RefundAdminService, Task<T>> action) => factory.InScope(services => action(Service(services, gateway)));

    private Task<OrderStatus> StatusOf(long orderId) =>
        factory.InScope(async services => (await TestData.Find<Order>(services.GetRequiredService<VibeDbContext>(), orderId)).OrderStatus);

    [Fact]
    public async Task Partial_refunds_add_up_to_the_payment_and_not_a_unit_more()
    {
        var gateway = new FakeGateway();
        var (orderId, paymentId) = await Order(100_000);

        Assert.Equal(20, (await Run(gateway, x => x.Create(orderId, Form(paymentId, 30_000)))).Value.Status);
        Assert.False((await Run(gateway, x => x.Create(orderId, Form(paymentId, 70_001)))).Success);
        Assert.Equal(20, (await Run(gateway, x => x.Create(orderId, Form(paymentId, 70_000)))).Value.Status);
        Assert.False((await Run(gateway, x => x.Create(orderId, Form(paymentId, 1)))).Success);

        Assert.Equal(2, gateway.Sent);
        // The gateway is told what was given back before, to split its own (converted) amount.
        Assert.Equal([(0, 30_000), (30_000, 70_000)], gateway.Quotes);
        var summary = (await Run(gateway, x => x.Get(orderId))).Value;
        Assert.Equal((100_000, 100_000, 0), (summary.PaidAmount, summary.RefundedAmount, summary.RefundableAmount));
        // Nobody asked to change the status.
        Assert.Equal(OrderStatus.PaymentReceived, await StatusOf(orderId));
    }

    [Fact]
    public async Task The_same_form_sent_twice_is_one_refund()
    {
        var gateway = new FakeGateway();
        var (orderId, paymentId) = await Order(100_000);
        var key = Guid.NewGuid().ToString();

        var answers = await Task.WhenAll(Enumerable.Range(0, 5).Select(_ => Run(gateway, x => x.Create(orderId, Form(paymentId, 40_000, key)))));
        var later = await Run(gateway, x => x.Create(orderId, Form(paymentId, 40_000, key)));

        // A racing copy may be told to reload, but the money is sent once.
        Assert.Equal(1, gateway.Sent);
        Assert.True(later.Success);
        Assert.All(answers.Where(x => x.Success), x => Assert.Equal(later.Value.Id, x.Value.Id));
        // The same key for another amount is a mistake, not a new refund.
        Assert.False((await Run(gateway, x => x.Create(orderId, Form(paymentId, 10_000, key)))).Success);
    }

    [Fact]
    public async Task Two_people_refunding_the_whole_order_at_once_give_it_back_once()
    {
        var gateway = new FakeGateway();
        var (orderId, paymentId) = await Order(100_000);

        var answers = await Task.WhenAll(Enumerable.Range(0, 8).Select(_ => Run(gateway, x => x.Create(orderId, Form(paymentId, 100_000)))));

        Assert.Single(answers, x => x.Success);
        Assert.Equal(1, gateway.Sent);
    }

    [Fact]
    public async Task A_refused_refund_can_be_made_again()
    {
        var gateway = new FakeGateway { Answer = new RefundAnswer(RefundOutcome.Failed, null, "Insufficient funds") };
        var (orderId, paymentId) = await Order(100_000);

        var refused = (await Run(gateway, x => x.Create(orderId, Form(paymentId, 100_000, setRefunded: true)))).Value;
        Assert.Equal((30, "Insufficient funds"), (refused.Status, refused.Message));
        Assert.Equal(OrderStatus.PaymentReceived, await StatusOf(orderId));

        gateway.Answer = new RefundAnswer(RefundOutcome.Succeeded, "re_2");
        Assert.Equal(20, (await Run(gateway, x => x.Create(orderId, Form(paymentId, 100_000)))).Value.Status);
    }

    [Fact]
    public async Task A_lost_answer_keeps_the_money_reserved_until_the_gateway_is_asked()
    {
        var gateway = new FakeGateway { Throws = true };
        var (orderId, paymentId) = await Order(100_000);

        var pending = (await Run(gateway, x => x.Create(orderId, Form(paymentId, 100_000, setRefunded: true)))).Value;
        Assert.Equal(10, pending.Status);
        Assert.False((await Run(gateway, x => x.Create(orderId, Form(paymentId, 100_000)))).Success);

        // Just sent: the gateway not knowing it yet proves nothing.
        Assert.Equal(10, (await Run(gateway, x => x.Check(orderId, pending.Id))).Value.Status);

        // It did arrive: the order follows, once.
        gateway.Lookup = new RefundAnswer(RefundOutcome.Succeeded, "re_9");
        var done = (await Run(gateway, x => x.Check(orderId, pending.Id))).Value;
        Assert.Equal((20, "re_9"), (done.Status, done.GatewayRefundId));
        Assert.Equal(OrderStatus.Refunded, await StatusOf(orderId));
        Assert.False((await Run(gateway, x => x.Resolve(orderId, pending.Id, new RefundResolveForm { Succeeded = false, Note = "x" }))).Success);
        Assert.Equal(1, gateway.Sent);
    }

    [Fact]
    public async Task A_refund_the_gateway_never_got_is_released_after_a_while()
    {
        var gateway = new FakeGateway { Throws = true };
        var (orderId, paymentId) = await Order(100_000);
        var pending = (await Run(gateway, x => x.Create(orderId, Form(paymentId, 100_000)))).Value;
        await factory.InScope(async services => await services.GetRequiredService<VibeDbContext>().Set<PaymentRefund>()
            .Where(x => x.Id == pending.Id)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.CreatedOn, DateTimeOffset.UtcNow.AddMinutes(-11))));

        Assert.Equal(30, (await Run(gateway, x => x.Check(orderId, pending.Id))).Value.Status);
        Assert.Equal(100_000, (await Run(gateway, x => x.Get(orderId))).Value.RefundableAmount);
    }

    [Fact]
    public async Task A_full_refund_moves_the_order_to_refunded_with_a_history_line_but_a_partial_one_never_does()
    {
        var gateway = new FakeGateway();
        var (orderId, paymentId) = await Order(100_000);

        await Run(gateway, x => x.Create(orderId, Form(paymentId, 40_000, setRefunded: true)));
        Assert.Equal(OrderStatus.PaymentReceived, await StatusOf(orderId));

        var last = (await Run(gateway, x => x.Create(orderId, Form(paymentId, 60_000, setRefunded: true)))).Value;
        Assert.Null(last.Warning);
        Assert.Equal(OrderStatus.Refunded, await StatusOf(orderId));
        await factory.InScope(async services =>
            Assert.Single(await TestData.Fresh<OrderHistory>(services.GetRequiredService<VibeDbContext>()).Where(x => x.OrderId == orderId && x.NewStatus == OrderStatus.Refunded).ToListAsync()));
    }

    [Fact]
    public async Task Cash_on_delivery_is_recorded_by_hand_and_only_once_it_was_collected()
    {
        var gateway = new FakeGateway();
        var (waiting, _) = await Order(50_000, "CashOnDelivery", OrderStatus.New, paid: false);
        Assert.False((await Run(gateway, x => x.Create(waiting, Form(null, 50_000, manual: true)))).Success);

        var (delivered, _) = await Order(50_000, "CashOnDelivery", OrderStatus.Complete, paid: false);
        Assert.False((await Run(gateway, x => x.Create(delivered, Form(null, 20_000)))).Success);
        Assert.Equal(20, (await Run(gateway, x => x.Create(delivered, Form(null, 20_000, manual: true)))).Value.Status);
        Assert.Equal(30_000, (await Run(gateway, x => x.Get(delivered))).Value.RefundableAmount);
        Assert.Equal(0, gateway.Sent);
    }

    [Fact]
    public async Task A_sellers_part_of_an_order_is_refunded_on_the_main_order()
    {
        var (main, _) = await Order(100_000);
        var (part, paymentId) = await Order(60_000, parentId: main);
        Assert.False((await Run(new FakeGateway(), x => x.Create(part, Form(paymentId, 10_000)))).Success);
    }

    [Fact]
    public async Task A_form_without_a_reason_amount_or_note_for_other_is_refused()
    {
        var gateway = new FakeGateway();
        var (orderId, paymentId) = await Order(100_000);
        var noReason = Form(paymentId, 10);
        noReason.Reason = "because";
        var other = Form(paymentId, 10);
        other.Reason = RefundReasons.Other;
        foreach (var form in new[] { noReason, other, Form(paymentId, 0), Form(paymentId, -5), Form(null, 10), Form(paymentId, 10, "a b c d e f g") })
        {
            Assert.False((await Run(gateway, x => x.Create(orderId, form))).Success);
        }

        Assert.Equal(0, gateway.Sent);
    }
}
