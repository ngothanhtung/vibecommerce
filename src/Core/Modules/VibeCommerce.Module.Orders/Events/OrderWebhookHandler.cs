using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Infrastructure.Events;
using VibeCommerce.Module.Core.Services;
using VibeCommerce.Module.Orders.Models;
using VibeCommerce.Module.Orders.Services;

namespace VibeCommerce.Module.Orders.Events;

/// <summary>Tells webhooks about orders: the order the shopper placed, not the parts it is split into per seller.</summary>
public class OrderWebhookHandler(IWebhookPublisher webhooks, IOrderWebhookData orderData, IRepository<Order> orderRepository)
    : IDomainEventHandler<OrderCreated>, IDomainEventHandler<OrderChanged>
{
    private readonly IWebhookPublisher _webhooks = webhooks;
    private readonly IOrderWebhookData _orderData = orderData;
    private readonly IRepository<Order> _orderRepository = orderRepository;

    public async Task Handle(OrderCreated domainEvent, CancellationToken cancellationToken)
    {
        var order = domainEvent.Order;
        if (order.ParentId == null && order.Parent == null)
        {
            await _webhooks.Publish(WebhookEvents.OrderCreated, () => _orderData.Get(order.Id));
        }
    }

    public Task Handle(OrderChanged domainEvent, CancellationToken cancellationToken) =>
        _webhooks.Publish(WebhookEvents.OrderUpdated, async () =>
            await _orderRepository.Query().AnyAsync(x => x.Id == domainEvent.OrderId && x.ParentId == null, cancellationToken)
                ? await _orderData.Get(domainEvent.OrderId, domainEvent.OldStatus == domainEvent.NewStatus ? null : domainEvent.OldStatus)
                : null);
}
