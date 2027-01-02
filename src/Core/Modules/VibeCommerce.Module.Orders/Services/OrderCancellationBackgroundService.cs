using System;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Infrastructure.Events;
using VibeCommerce.Module.Orders.Events;
using VibeCommerce.Module.Orders.Models;

namespace VibeCommerce.Module.Orders.Services;

/// <summary>
/// Cancels orders nobody paid, so their stock can be sold again (back office host only): an order still waiting for its payment
/// after setting Orders.PendingPaymentMinutes (0 = never), one whose payment failed after <see cref="FailedAfter"/>.
/// </summary>
public class OrderCancellationBackgroundService(IServiceScopeFactory scopeFactory, IConfiguration configuration, ILogger<OrderCancellationBackgroundService> logger) : BackgroundService
{
    public const string PendingMinutesSetting = "Orders.PendingPaymentMinutes";

    /// <summary>Longer than the pay page of a gateway stays open, or the shopper pays for an order that is already canceled.</summary>
    public const int DefaultPendingMinutes = 120;

    private static readonly TimeSpan FailedAfter = TimeSpan.FromMinutes(5);
    private static readonly TimeSpan Interval = TimeSpan.FromMinutes(1);
    private const long SystemUserId = 2;

    private readonly IServiceScopeFactory _scopeFactory = scopeFactory;
    private readonly IConfiguration _configuration = configuration;
    private readonly ILogger _logger = logger;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            await Task.Delay(Interval, stoppingToken);
            try
            {
                await CancelUnpaid(stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                // Database restarting…: an exception leaving this method would stop the whole host.
                _logger.LogError(ex, "Looking for unpaid orders failed");
            }
        }
    }

    /// <summary>Cancels what is overdue now. An order that cannot be canceled is logged and tried again the next time.</summary>
    public async Task CancelUnpaid(CancellationToken cancellationToken)
    {
        var now = DateTimeOffset.UtcNow;
        var minutes = _configuration.GetValue(PendingMinutesSetting, DefaultPendingMinutes);
        await Cancel(OrderStatus.PaymentFailed, now - FailedAfter, cancellationToken);
        if (minutes > 0)
        {
            await Cancel(OrderStatus.PendingPayment, now.AddMinutes(-minutes), cancellationToken);
        }
    }

    private async Task Cancel(OrderStatus status, DateTimeOffset before, CancellationToken cancellationToken)
    {
        long[] ids;
        using (var scope = _scopeFactory.CreateScope())
        {
            ids = await scope.ServiceProvider.GetRequiredService<IRepository<Order>>().Query()
                .Where(x => x.OrderStatus == status && x.LatestUpdatedOn < before)
                .OrderBy(x => x.Id).Select(x => x.Id).ToArrayAsync(cancellationToken);
        }

        foreach (var id in ids)
        {
            try
            {
                await Cancel(id, status, before, cancellationToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogError(ex, "Unpaid order {OrderId} could not be canceled", id);
            }
        }
    }

    private async Task Cancel(long id, OrderStatus status, DateTimeOffset before, CancellationToken cancellationToken)
    {
        // One DbContext each: what fails for one order does not stay behind for the next.
        using var scope = _scopeFactory.CreateScope();
        var orders = scope.ServiceProvider.GetRequiredService<IRepository<Order>>();
        using var transaction = orders.BeginTransaction();
        // Only while it is still unpaid: a payment may have come in since the list was read.
        var now = DateTimeOffset.UtcNow;
        var canceled = await orders.Query()
            .Where(x => x.Id == id && x.OrderStatus == status && x.LatestUpdatedOn < before)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.OrderStatus, OrderStatus.Canceled).SetProperty(x => x.LatestUpdatedOn, now), cancellationToken);
        if (canceled == 0)
        {
            return;
        }

        await scope.ServiceProvider.GetRequiredService<IDomainEventPublisher>().Publish(new OrderChanged
        {
            OrderId = id,
            OldStatus = status,
            NewStatus = OrderStatus.Canceled,
            UserId = SystemUserId,
            Order = await orders.Query().FirstAsync(x => x.Id == id, cancellationToken),
            Note = "System canceled"
        }, cancellationToken);
        await orders.SaveChangesAsync();
        transaction.Commit();
    }
}
