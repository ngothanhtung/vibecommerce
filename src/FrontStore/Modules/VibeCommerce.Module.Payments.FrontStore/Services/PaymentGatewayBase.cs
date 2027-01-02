using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using VibeCommerce.Infrastructure;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Infrastructure.Events;
using VibeCommerce.Infrastructure.Json;
using VibeCommerce.Module.Checkouts.Models;
using VibeCommerce.Module.Checkouts.Services;
using VibeCommerce.Module.Checkouts.ViewModels;
using VibeCommerce.Module.Core.Services;
using VibeCommerce.Module.Orders.Emails;
using VibeCommerce.Module.Orders.Events;
using VibeCommerce.Module.Orders.Models;
using VibeCommerce.Module.Orders.Services;
using VibeCommerce.Module.Payments.Models;

namespace VibeCommerce.Module.Payments.FrontStore.Services;

/// <summary>Repositories and services every gateway needs (one constructor argument instead of eight).</summary>
public class PaymentGatewayServices(
    IRepositoryWithTypedId<PaymentProvider, string> providers,
    IRepositoryWithTypedId<Checkout, Guid> checkouts,
    ICheckoutService checkoutService,
    IOrderService orderService,
    IRepository<Order> orders,
    IRepository<Payment> payments,
    IDomainEventPublisher events,
    IStaffNotifier notifier,
    IOrderEmails orderEmails)
{
    public IRepositoryWithTypedId<PaymentProvider, string> Providers { get; } = providers;

    public IRepositoryWithTypedId<Checkout, Guid> Checkouts { get; } = checkouts;

    public ICheckoutService CheckoutService { get; } = checkoutService;

    public IOrderService OrderService { get; } = orderService;

    public IRepository<Order> Orders { get; } = orders;

    public IRepository<Payment> Payments { get; } = payments;

    public IDomainEventPublisher Events { get; } = events;

    public IStaffNotifier Notifier { get; } = notifier;

    public IOrderEmails OrderEmails { get; } = orderEmails;
}

/// <summary>Checks and bookkeeping shared by the gateways.</summary>
public abstract class PaymentGatewayBase(PaymentGatewayServices services) : IPaymentGateway
{
    private PaymentProvider _provider;

    protected PaymentGatewayServices Services { get; } = services;

    public abstract string ProviderId { get; }

    public abstract PaymentFlow Flow { get; }

    /// <summary>Stored on orders and payments (e.g. "MomoPayment").</summary>
    protected virtual string PaymentMethodName => ProviderId;

    public virtual Task<Result<IDictionary<string, object>>> Prepare(PaymentRequest request)
        => Task.FromResult(Result.Ok<IDictionary<string, object>>(new Dictionary<string, object>()));

    public abstract Task<Result<PaymentOutcome>> Pay(PaymentRequest request);

    public virtual Task<Result<PaymentOutcome>> Confirm(long customerId, IDictionary<string, string> data)
        => Task.FromResult(Result.Fail<PaymentOutcome>("not-supported"));

    public virtual Task<bool> Notify(IDictionary<string, string> data) => Task.FromResult(false);

    protected async Task<PaymentProvider> GetProvider()
    {
        return _provider ??= await Services.Providers.Query().AsNoTracking().FirstOrDefaultAsync(x => x.Id == ProviderId);
    }

    /// <summary>The provider's settings (AdditionalSettings JSON), or a new instance when there are none.</summary>
    protected async Task<TSetting> GetSetting<TSetting>() where TSetting : new()
    {
        var provider = await GetProvider();
        return string.IsNullOrEmpty(provider?.AdditionalSettings)
            ? new TSetting()
            : VibeJson.Deserialize<TSetting>(provider.AdditionalSettings) ?? new TSetting();
    }

    /// <summary>
    /// The checkout the shopper may pay now: the method is enabled, the checkout is theirs, not ordered yet
    /// and its delivery step is saved.
    /// </summary>
    protected async Task<Result<CheckoutVm>> CheckCheckout(PaymentRequest request)
    {
        var provider = await GetProvider();
        if (provider == null || !provider.IsEnabled)
        {
            return Result.Fail<CheckoutVm>("payment-method-unavailable");
        }

        var vm = await CheckCheckoutState(request);
        if (vm.Success && !vm.Value.PaymentRequired)
        {
            // Reward points and gift cards cover the order: NoPaymentGateway places it.
            return Result.Fail<CheckoutVm>("payment-not-required");
        }

        return vm;
    }

    /// <summary>The checkout is the shopper's, not ordered yet and its delivery step is saved (whatever the payment method).</summary>
    protected async Task<Result<CheckoutVm>> CheckCheckoutState(PaymentRequest request)
    {
        var checkout = await Services.Checkouts.Query()
            .Where(x => x.Id == request.CheckoutId && x.CustomerId == request.CustomerId)
            .Select(x => new { x.ShippingData, x.OrderedOn })
            .FirstOrDefaultAsync();
        if (checkout == null)
        {
            return Result.Fail<CheckoutVm>("checkout-not-found");
        }

        if (checkout.OrderedOn.HasValue)
        {
            return Result.Fail<CheckoutVm>(OrderService.CheckoutAlreadyOrdered);
        }

        if (string.IsNullOrEmpty(checkout.ShippingData))
        {
            return Result.Fail<CheckoutVm>("delivery-information-missing");
        }

        var vm = await Services.CheckoutService.GetCheckoutDetails(request.CheckoutId);
        return vm == null ? Result.Fail<CheckoutVm>("checkout-not-found") : Result.Ok(vm);
    }

    protected Task<Result<Order>> CreateOrder(Guid checkoutId, decimal paymentFee, OrderStatus status = OrderStatus.PendingPayment)
        => Services.OrderService.CreateOrder(checkoutId, PaymentMethodName, paymentFee, status);

    protected static decimal Fee(decimal total, decimal percent) => percent <= 0 ? 0 : total / 100 * percent;

    /// <summary>The shopper's order (any customer when <paramref name="customerId"/> is null), or null.</summary>
    protected Task<Order> FindOrder(long orderId, long? customerId)
        => Services.Orders.Query().FirstOrDefaultAsync(x => x.Id == orderId && (customerId == null || x.CustomerId == customerId));

    /// <summary>
    /// Records the gateway's answer: a Payment row and the order status (PaymentReceived / PaymentFailed). The return URL
    /// and the notification may both bring the same answer: it is recorded once, later ones return the order's current state.
    /// Money that comes in late is never lost: it still pays an order whose payment had failed, and for an order canceled
    /// meanwhile it is recorded (so it can be refunded) and shown on the bell, while the order stays canceled: its stock,
    /// points and gift cards were given back, so staff decide what to do with it.
    /// </summary>
    protected async Task<PaymentOutcome> RecordPayment(Order order, bool succeeded, string transactionId, string failureMessage = null)
    {
        var now = DateTimeOffset.UtcNow;
        OrderStatus oldStatus;
        OrderStatus status;
        using (var transaction = Services.Payments.BeginTransaction())
        {
            // Locks the order row: answers (and the automatic cancellation) coming together are handled one after the other.
            await Services.Orders.Query().Where(x => x.Id == order.Id)
                .ExecuteUpdateAsync(s => s.SetProperty(x => x.LatestUpdatedOn, x => x.LatestUpdatedOn));
            oldStatus = await Services.Orders.Query().Where(x => x.Id == order.Id).Select(x => x.OrderStatus).FirstAsync();
            if (succeeded ? await IsRecorded(order.Id, transactionId) : oldStatus != OrderStatus.PendingPayment)
            {
                return await CurrentOutcome(order.Id);
            }

            status = !succeeded ? OrderStatus.PaymentFailed
                : oldStatus is OrderStatus.PendingPayment or OrderStatus.PaymentFailed ? OrderStatus.PaymentReceived
                : oldStatus;
            await Services.Orders.Query().Where(x => x.Id == order.Id)
                .ExecuteUpdateAsync(s => s.SetProperty(x => x.OrderStatus, status).SetProperty(x => x.LatestUpdatedOn, now));
            var payment = new Payment
            {
                OrderId = order.Id,
                Amount = order.OrderTotal,
                PaymentFee = order.PaymentFeeAmount,
                PaymentMethod = PaymentMethodName,
                GatewayTransactionId = transactionId,
                Status = succeeded ? PaymentStatus.Succeeded : PaymentStatus.Failed,
                FailureMessage = succeeded ? null : failureMessage,
                CreatedOn = now
            };
            Services.Payments.Add(payment);
            // Keep the tracked instance in line with the row (callers return it).
            order.OrderStatus = status;
            order.LatestUpdatedOn = now;
            await Services.Payments.SaveChangesAsync();
            if (succeeded && IsLost(status))
            {
                await Services.Notifier.Notify(StaffNotificationKinds.LatePayment, order.Id, new { Total = order.OrderTotal, Method = PaymentMethodName });
            }
            else if (succeeded)
            {
                await Services.OrderEmails.PaymentSucceeded(order.Id, payment.Id, payment.Amount);
            }

            transaction.Commit();
        }

        // Order history, reward points (an order may earn its points once paid).
        await Services.Events.Publish(new OrderChanged
        {
            OrderId = order.Id,
            Order = order,
            OldStatus = oldStatus,
            NewStatus = status,
            UserId = order.CustomerId,
            Note = !succeeded ? failureMessage
                : IsLost(status) ? $"{PaymentMethodName}: payment received after the order was canceled, transaction {transactionId}"
                : null
        });
        return succeeded
            ? Paid(order)
            : new PaymentOutcome { Order = order, Status = PaymentOutcomeStatus.Failed, Message = failureMessage };
    }

    /// <summary>The outcome matching an order's status now (for repeated confirmations).</summary>
    protected async Task<PaymentOutcome> CurrentOutcome(long orderId)
    {
        var order = await Services.Orders.Query().AsNoTracking().FirstAsync(x => x.Id == orderId);
        return order.OrderStatus switch
        {
            OrderStatus.PendingPayment => new PaymentOutcome { Order = order, Status = PaymentOutcomeStatus.Pending },
            OrderStatus.PaymentFailed => new PaymentOutcome { Order = order, Status = PaymentOutcomeStatus.Failed },
            OrderStatus.New => new PaymentOutcome { Order = order, Status = PaymentOutcomeStatus.Placed },
            OrderStatus.Canceled when !await IsRecorded(orderId, null) => new PaymentOutcome { Order = order, Status = PaymentOutcomeStatus.Failed, Message = "The order was canceled." },
            _ => Paid(order)
        };
    }

    private static PaymentOutcome Paid(Order order) => order.OrderStatus == OrderStatus.Canceled
        ? new PaymentOutcome { Order = order, Status = PaymentOutcomeStatus.Late, Message = "We received your payment, but the order had already been canceled. The store will contact you about the order or a refund." }
        : new PaymentOutcome { Order = order, Status = PaymentOutcomeStatus.Paid };

    private static bool IsLost(OrderStatus status) => status is OrderStatus.Canceled or OrderStatus.Refunded;

    /// <summary>Whether the order has this successful payment (any, without a transaction id).</summary>
    private Task<bool> IsRecorded(long orderId, string transactionId) =>
        Services.Payments.Query().AnyAsync(x => x.OrderId == orderId && x.Status == PaymentStatus.Succeeded
            && (string.IsNullOrEmpty(transactionId) || x.GatewayTransactionId == transactionId));
}

public class PaymentGatewayRegistry(IEnumerable<IPaymentGateway> gateways) : IPaymentGatewayRegistry
{
    private readonly Dictionary<string, IPaymentGateway> _gateways = gateways.GroupBy(x => x.ProviderId, StringComparer.OrdinalIgnoreCase).ToDictionary(g => g.Key, g => g.Last(), StringComparer.OrdinalIgnoreCase);

    public IReadOnlyCollection<IPaymentGateway> All => _gateways.Values;

    public IPaymentGateway Find(string providerId)
        => !string.IsNullOrEmpty(providerId) && _gateways.TryGetValue(providerId, out var gateway) ? gateway : null;
}

/// <summary>Helpers for gateway values (query strings, form posts, JSON notifications).</summary>
public static class PaymentData
{
    public static string Get(IDictionary<string, string> data, string key)
    {
        if (data == null)
        {
            return null;
        }

        if (data.TryGetValue(key, out var value))
        {
            return value;
        }

        return data.FirstOrDefault(x => string.Equals(x.Key, key, StringComparison.OrdinalIgnoreCase)).Value;
    }

    /// <summary>Maps values onto a gateway DTO (property names matched case-insensitively, [JsonPropertyName] honoured, text read as numbers).</summary>
    public static T To<T>(IDictionary<string, string> data)
        => JsonSerializer.SerializeToNode(data ?? new Dictionary<string, string>()).Deserialize<T>(VibeJson.Default);

    /// <summary>Flattens a JSON object's top-level values to strings.</summary>
    public static IDictionary<string, string> FromJson(string json)
    {
        var result = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        if (string.IsNullOrWhiteSpace(json))
        {
            return result;
        }

        if (JsonNode.Parse(json) is JsonObject obj)
        {
            foreach (var (name, value) in obj)
            {
                result[name] = value.Text();
            }
        }

        return result;
    }
}
