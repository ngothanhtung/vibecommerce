using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using VibeCommerce.Infrastructure;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Module.Core.BackOffice.Services;
using VibeCommerce.Module.Orders.BackOffice.Services;
using VibeCommerce.Module.Orders.BackOffice.ViewModels;
using VibeCommerce.Module.Orders.Emails;
using VibeCommerce.Module.Orders.Models;
using VibeCommerce.Module.Orders.Services;
using VibeCommerce.Module.Core.Services;
using VibeCommerce.Module.Payments.BackOffice.Services.Refunds;
using VibeCommerce.Module.Payments.BackOffice.ViewModels;
using VibeCommerce.Module.Payments.Models;

namespace VibeCommerce.Module.Payments.BackOffice.Services;

/// <summary>
/// Gives money back for an order, fully or in parts: through the gateway that took the payment when it can
/// (<see cref="IRefundGateway"/>), else recorded as paid back by hand. Never more than what was paid: refunds still pending
/// count as given back, and the order row is locked while a refund is being booked.
/// </summary>
public interface IRefundAdminService
{
    Task<Result<OrderRefunds>> Get(long orderId);

    /// <summary>Refunds an amount. The answer's status tells whether the money is back, still pending or refused.</summary>
    Task<Result<RefundItem>> Create(long orderId, RefundForm form);

    /// <summary>Asks the gateway what became of a pending refund (moves no money).</summary>
    Task<Result<RefundItem>> Check(long orderId, long refundId);

    /// <summary>Settles a pending refund by hand.</summary>
    Task<Result<RefundItem>> Resolve(long orderId, long refundId, RefundResolveForm form);
}

public class RefundAdminService(
    IRepository<PaymentRefund> refundRepository,
    IRepository<Payment> paymentRepository,
    IRepository<Order> orderRepository,
    IEnumerable<IRefundGateway> gateways,
    IOrderAdminService orders,
    IBackOfficeContext backOffice,
    IWebhookPublisher webhooks,
    IOrderWebhookData orderData,
    IOrderEmails orderEmails,
    IConfiguration configuration,
    ILogger<RefundAdminService> logger) : IRefundAdminService
{
    /// <summary>A refund the gateway does not know this long after it was sent never arrived.</summary>
    private static readonly TimeSpan LostAfter = TimeSpan.FromMinutes(10);

    private readonly IRepository<PaymentRefund> _refundRepository = refundRepository;
    private readonly IRepository<Payment> _paymentRepository = paymentRepository;
    private readonly IRepository<Order> _orderRepository = orderRepository;
    private readonly IEnumerable<IRefundGateway> _gateways = gateways;
    private readonly IOrderAdminService _orders = orders;
    private readonly IBackOfficeContext _backOffice = backOffice;
    private readonly IWebhookPublisher _webhooks = webhooks;
    private readonly IOrderWebhookData _orderData = orderData;
    private readonly IOrderEmails _orderEmails = orderEmails;
    private readonly IConfiguration _configuration = configuration;
    private readonly ILogger<RefundAdminService> _logger = logger;

    public async Task<Result<OrderRefunds>> Get(long orderId)
    {
        var order = await _orderRepository.Query().AsNoTracking().FirstOrDefaultAsync(x => x.Id == orderId);
        if (order == null)
        {
            return Result.Fail<OrderRefunds>(ResultErrors.NotFound);
        }

        var sources = await Sources(order);
        return Result.Ok(new OrderRefunds(
            sources.Sum(x => x.PaidAmount),
            sources.Sum(x => x.RefundedAmount),
            sources.Sum(x => x.PendingAmount),
            sources.Sum(x => x.RefundableAmount),
            Problem(order),
            sources,
            await Items().Where(x => x.OrderId == orderId).OrderByDescending(x => x.Id).Select(ToItem).ToListAsync()));
    }

    public async Task<Result<RefundItem>> Create(long orderId, RefundForm form)
    {
        if (Invalid(form) is { } invalid)
        {
            return Result.Fail<RefundItem>(invalid);
        }

        // The same form sent twice (double click, retry after a lost connection) is one refund.
        if (await Repeated(orderId, form) is { } repeated)
        {
            return repeated;
        }

        var order = await _orderRepository.Query().AsNoTracking().FirstOrDefaultAsync(x => x.Id == orderId);
        if (order == null)
        {
            return Result.Fail<RefundItem>(ResultErrors.NotFound);
        }

        var checkedSource = await Source(order, form);
        if (!checkedSource.Success)
        {
            return Result.Fail<RefundItem>(checkedSource.Error);
        }

        // The gateway is asked before the order is locked: its answer may take a while.
        var (source, amount, _) = checkedSource.Value;
        var payment = form.PaymentId == null ? null : await _paymentRepository.Query().AsNoTracking().FirstAsync(x => x.Id == form.PaymentId);
        var gateway = form.IsManual ? null : Gateway(payment);
        var quote = gateway == null ? null : await gateway.Quote(payment, source.PaidAmount - source.RefundableAmount, amount, CancellationToken.None);
        if (quote?.Problem != null)
        {
            return Result.Fail<RefundItem>(quote.Problem);
        }

        PaymentRefund refund;
        using (var transaction = _refundRepository.BeginTransaction())
        {
            // Locks the order row until the refund is booked: two refunds of an order cannot both take the same money.
            var now = DateTimeOffset.UtcNow;
            await _orderRepository.Query().Where(x => x.Id == orderId).ExecuteUpdateAsync(s => s.SetProperty(x => x.LatestUpdatedOn, now));
            if (await Repeated(orderId, form) is { } raced)
            {
                return raced;
            }

            var locked = await Source(order, form);
            if (!locked.Success)
            {
                return Result.Fail<RefundItem>(locked.Error);
            }

            if (locked.Value.Source.RefundableAmount != source.RefundableAmount)
            {
                return Result.Fail<RefundItem>("Another refund was just made for this order. Reload and try again.");
            }

            refund = new PaymentRefund
            {
                OrderId = orderId,
                PaymentId = form.PaymentId,
                PaymentMethod = source.PaymentMethod,
                Amount = amount,
                Reason = form.Reason,
                Note = string.IsNullOrWhiteSpace(form.Note) ? null : form.Note.Trim(),
                IsManual = form.IsManual,
                Status = form.IsManual ? RefundStatus.Succeeded : RefundStatus.Pending,
                CompletedOn = form.IsManual ? now : null,
                RequestKey = form.RequestKey,
                GatewayAmount = quote?.Amount,
                GatewayCurrency = quote?.Currency,
                SetsOrderRefunded = form.SetOrderRefunded && locked.Value.OrderLeft == amount,
                CreatedOn = now,
                CreatedById = (await _backOffice.GetUser()).Id
            };
            _refundRepository.Add(refund);
            await _refundRepository.SaveChangesAsync();
            if (refund.Status == RefundStatus.Succeeded)
            {
                await _orderEmails.RefundSucceeded(orderId, refund.Id, refund.Amount);
            }

            transaction.Commit();
        }

        if (gateway == null)
        {
            return await Done(refund.Id);
        }

        // Not tied to the browser's connection: whoever closes the page still gets the answer recorded.
        RefundAnswer answer;
        try
        {
            answer = await gateway.Send(payment, refund, CancellationToken.None);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Refund {RefundId} of order {OrderId} may or may not have reached {PaymentMethod}", refund.Id, orderId, payment.PaymentMethod);
            answer = new RefundAnswer(RefundOutcome.Pending);
        }

        return await Apply(refund, answer);
    }

    public async Task<Result<RefundItem>> Check(long orderId, long refundId)
    {
        var refund = await _refundRepository.Query().AsNoTracking().Include(x => x.Payment).FirstOrDefaultAsync(x => x.Id == refundId && x.OrderId == orderId);
        if (refund == null)
        {
            return Result.Fail<RefundItem>(ResultErrors.NotFound);
        }

        if (refund.Status != RefundStatus.Pending)
        {
            return Result.Ok(await Item(refundId));
        }

        if (Gateway(refund.Payment) is not { } gateway || !await gateway.IsConfigured())
        {
            return Result.Fail<RefundItem>("The payment gateway is not set up, so this cannot be checked.");
        }

        var answer = await gateway.Check(refund.Payment, refund, CancellationToken.None);
        if (answer.Outcome == RefundOutcome.NotFound)
        {
            answer = DateTimeOffset.UtcNow - refund.CreatedOn > LostAfter
                ? new RefundAnswer(RefundOutcome.Failed, null, "The payment gateway never received this refund request.")
                : new RefundAnswer(RefundOutcome.Pending, null, "The payment gateway does not know this request yet. Check again in 10 minutes.");
        }

        return await Apply(refund, answer);
    }

    public async Task<Result<RefundItem>> Resolve(long orderId, long refundId, RefundResolveForm form)
    {
        var refund = await _refundRepository.Query().AsNoTracking().FirstOrDefaultAsync(x => x.Id == refundId && x.OrderId == orderId);
        if (refund == null)
        {
            return Result.Fail<RefundItem>(ResultErrors.NotFound);
        }

        if (refund.Status != RefundStatus.Pending)
        {
            return Result.Fail<RefundItem>("This refund already has a result.");
        }

        if (string.IsNullOrWhiteSpace(form.Note))
        {
            return Result.Fail<RefundItem>("Note where you checked.");
        }

        var user = await _backOffice.GetUser();
        return await Apply(refund, new RefundAnswer(form.Succeeded ? RefundOutcome.Succeeded : RefundOutcome.Failed, null, $"{user.FullName}: {form.Note.Trim()}"));
    }

    /// <summary>Saves the gateway's answer once: a refund that already has a final result keeps it.</summary>
    private async Task<Result<RefundItem>> Apply(PaymentRefund refund, RefundAnswer answer)
    {
        var status = answer.Outcome switch
        {
            RefundOutcome.Succeeded => RefundStatus.Succeeded,
            RefundOutcome.Failed => RefundStatus.Failed,
            _ => RefundStatus.Pending
        };
        DateTimeOffset? completedOn = status == RefundStatus.Pending ? null : DateTimeOffset.UtcNow;
        // With its email: if that cannot be saved the refund stays pending, its amount stays reserved and it can be checked again.
        using var transaction = _refundRepository.BeginTransaction();
        var saved = await _refundRepository.Query()
            .Where(x => x.Id == refund.Id && x.Status == RefundStatus.Pending)
            .ExecuteUpdateAsync(s => s
                .SetProperty(x => x.Status, status)
                .SetProperty(x => x.Message, answer.Message)
                .SetProperty(x => x.GatewayRefundId, x => answer.RefundId ?? x.GatewayRefundId)
                .SetProperty(x => x.CompletedOn, completedOn));
        var succeeded = saved == 1 && status == RefundStatus.Succeeded;
        if (succeeded)
        {
            await _orderEmails.RefundSucceeded(refund.OrderId, refund.Id, refund.Amount);
        }

        transaction.Commit();
        return succeeded ? await Done(refund.Id) : Result.Ok(await Item(refund.Id));
    }

    /// <summary>
    /// The money is back: moves the order to "Refunded" when that was asked. A failure there must not look like a failed refund,
    /// or it would be made again.
    /// </summary>
    private async Task<Result<RefundItem>> Done(long refundId)
    {
        var refund = await _refundRepository.Query().AsNoTracking().FirstAsync(x => x.Id == refundId);
        string warning = null;
        if (refund.SetsOrderRefunded)
        {
            try
            {
                var status = await _orderRepository.Query().Where(x => x.Id == refund.OrderId).Select(x => x.OrderStatus).FirstAsync();
                if (status is not (OrderStatus.Refunded or OrderStatus.Canceled))
                {
                    var changed = await _orders.ChangeStatus(refund.OrderId, new OrderStatusForm { StatusId = (int)OrderStatus.Refunded, Note = refund.Note });
                    warning = changed.Success ? null : changed.Error;
                }
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Refund {RefundId} is done but order {OrderId} could not be moved to Refunded", refundId, refund.OrderId);
                warning = "The money was refunded but the order status could not be changed. Update the status yourself.";
            }
        }

        try
        {
            await _webhooks.Publish(WebhookEvents.OrderRefunded, async () => new
            {
                refund.Id,
                refund.Amount,
                refund.Reason,
                refund.PaymentId,
                refund.PaymentMethod,
                refund.GatewayRefundId,
                refund.CompletedOn,
                Order = await _orderData.Get(refund.OrderId)
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Refund {RefundId} is done but could not be announced to the webhooks", refundId);
        }

        return Result.Ok(await Item(refundId) with { Warning = warning });
    }

    /// <summary>The payment to refund and the exact amount, when it can be given back now; <c>OrderLeft</c> = refundable on the whole order.</summary>
    private async Task<Result<(RefundSource Source, decimal Amount, decimal OrderLeft)>> Source(Order order, RefundForm form)
    {
        static Result<(RefundSource, decimal, decimal)> Fail(string error) => Result.Fail<(RefundSource, decimal, decimal)>(error);

        if (Problem(order) is { } problem)
        {
            return Fail(problem);
        }

        var sources = await Sources(order);
        var source = sources.FirstOrDefault(x => x.PaymentId == form.PaymentId);
        if (source == null)
        {
            return Fail("This payment cannot be refunded.");
        }

        if (!form.IsManual && !source.Automatic)
        {
            return Fail("This method cannot refund automatically. Refund it elsewhere, then record it.");
        }

        return Amount(form.Amount, source.RefundableAmount) is { } amount
            ? Result.Ok((source, amount, sources.Sum(x => x.RefundableAmount)))
            : Fail("The amount is more than what is left to refund.");
    }

    private async Task<Result<RefundItem>> Repeated(long orderId, RefundForm form)
    {
        var existing = await _refundRepository.Query().AsNoTracking()
            .Where(x => x.RequestKey == form.RequestKey)
            .Select(x => new { x.Id, x.OrderId, x.PaymentId, x.Amount })
            .FirstOrDefaultAsync();
        return existing == null ? null
            : existing.OrderId == orderId && existing.PaymentId == form.PaymentId && Amount(form.Amount, existing.Amount) == existing.Amount
                ? Result.Ok(await Item(existing.Id))
                : Result.Fail<RefundItem>("This form was already used for another refund. Open it again.");
    }

    private static string Invalid(RefundForm form) =>
        form.Amount <= 0 ? "Enter a refund amount above 0."
        : !RefundReasons.All.Contains(form.Reason) ? "Choose a reason for the refund."
        : form.Reason == RefundReasons.Other && string.IsNullOrWhiteSpace(form.Note) ? "Write the reason for the refund in the note."
        : string.IsNullOrWhiteSpace(form.RequestKey) || form.RequestKey.Any(c => !char.IsAsciiLetterOrDigit(c) && c != '-') ? "The form is not valid. Open it again."
        : null;

    /// <summary>The amount to refund; what is left, when that only differs by decimals the store's currency does not show. Null = too much.</summary>
    private decimal? Amount(decimal asked, decimal left)
    {
        var decimals = _configuration.GetValue("Global.CurrencyDecimalPlace", 2);
        if (left > 0 && asked == decimal.Round(left, decimals, MidpointRounding.AwayFromZero))
        {
            return left;
        }

        return asked <= left ? asked : null;
    }

    /// <summary>Payments are recorded on the order the shopper placed, not on the sellers' parts of it.</summary>
    private static string Problem(Order order) =>
        order.ParentId != null ? "This is a seller's part of an order. Refund it on the main order." : null;

    private async Task<List<RefundSource>> Sources(Order order)
    {
        var payments = await _paymentRepository.Query().AsNoTracking()
            .Where(x => x.OrderId == order.Id && x.Status == PaymentStatus.Succeeded)
            .OrderBy(x => x.Id)
            .ToListAsync();
        var refunds = await _refundRepository.Query()
            .Where(x => x.OrderId == order.Id && x.Status != RefundStatus.Failed)
            .Select(x => new { x.PaymentId, x.Amount, x.Status })
            .ToListAsync();

        RefundSource Source(long? paymentId, string method, string transactionId, decimal paid, bool automatic, DateTimeOffset? paidOn)
        {
            var refunded = refunds.Where(x => x.PaymentId == paymentId && x.Status == RefundStatus.Succeeded).Sum(x => x.Amount);
            var pending = refunds.Where(x => x.PaymentId == paymentId && x.Status == RefundStatus.Pending).Sum(x => x.Amount);
            return new RefundSource(paymentId, method, transactionId, paid, refunded, pending, Math.Max(paid - refunded - pending, 0), automatic, paidOn);
        }

        var sources = new List<RefundSource>();
        foreach (var payment in payments)
        {
            var automatic = !string.IsNullOrEmpty(payment.GatewayTransactionId) && Gateway(payment) is { } gateway && await gateway.IsConfigured();
            sources.Add(Source(payment.Id, payment.PaymentMethod, payment.GatewayTransactionId, payment.Amount, automatic, payment.CreatedOn));
        }

        // Cash on delivery leaves no payment row: what was collected is the order total, once the order got that far.
        if (payments.Count == 0 && order.ParentId == null && order.OrderTotal > 0
            && (refunds.Count > 0 || order.OrderStatus is OrderStatus.PaymentReceived or OrderStatus.Shipped or OrderStatus.Complete or OrderStatus.Refunded or OrderStatus.Closed))
        {
            sources.Add(Source(null, order.PaymentMethod, null, order.OrderTotal, false, null));
        }

        return sources;
    }

    private IRefundGateway Gateway(Payment payment) =>
        payment == null ? null : _gateways.FirstOrDefault(x => string.Equals(x.PaymentMethod, payment.PaymentMethod, StringComparison.OrdinalIgnoreCase));

    private IQueryable<PaymentRefund> Items() => _refundRepository.Query().AsNoTracking();

    private Task<RefundItem> Item(long id) => Items().Where(x => x.Id == id).Select(ToItem).FirstAsync();

    private static readonly System.Linq.Expressions.Expression<Func<PaymentRefund, RefundItem>> ToItem = x => new RefundItem(
        x.Id, x.PaymentId, x.PaymentMethod, x.Amount, x.Reason, x.Note, (int)x.Status, x.IsManual, x.GatewayAmount, x.GatewayCurrency,
        x.GatewayRefundId, x.Message, x.CreatedOn, x.CreatedBy.FullName, x.CompletedOn, null);
}
