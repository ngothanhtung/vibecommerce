using System.Threading;
using System.Threading.Tasks;
using VibeCommerce.Infrastructure.Events;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Core.Services;

namespace VibeCommerce.Module.Inventory.Event;

/// <summary>What can be sold of a product just fell to its reorder level in a warehouse, or to nothing in the whole store (<see cref="WarehouseName"/> null).</summary>
public class StockLow : IDomainEvent
{
    public long ProductId { get; init; }

    public string ProductName { get; init; }

    public string Sku { get; init; }

    public string WarehouseName { get; init; }

    public int Left { get; init; }
}

/// <summary>Shows it on the bell of the back office, once a day per product.</summary>
public class StockLowNotifyStaffHandler(IStaffNotifier notifier) : IDomainEventHandler<StockLow>
{
    private readonly IStaffNotifier _notifier = notifier;

    public Task Handle(StockLow domainEvent, CancellationToken cancellationToken) =>
        _notifier.Notify(StaffNotificationKinds.LowStock, domainEvent.ProductId,
            new { Product = domainEvent.ProductName, domainEvent.Sku, Warehouse = domainEvent.WarehouseName, domainEvent.Left }, quietHours: 24);
}

public class StockLowWebhookHandler(IWebhookPublisher webhooks) : IDomainEventHandler<StockLow>
{
    private readonly IWebhookPublisher _webhooks = webhooks;

    public Task Handle(StockLow domainEvent, CancellationToken cancellationToken) =>
        _webhooks.Publish(WebhookEvents.StockLow, () => Task.FromResult<object>(new
        {
            domainEvent.ProductId,
            domainEvent.Sku,
            Name = domainEvent.ProductName,
            Warehouse = domainEvent.WarehouseName,
            Available = domainEvent.Left
        }));
}
