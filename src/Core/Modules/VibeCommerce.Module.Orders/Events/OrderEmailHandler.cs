using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Infrastructure.Events;
using VibeCommerce.Module.Orders.Emails;
using VibeCommerce.Module.Orders.Models;

namespace VibeCommerce.Module.Orders.Events;

/// <summary>
/// Tells the customer that the order was placed or canceled. Runs after the order history was written, whose line is the
/// cancellation's identity, and in the transaction of the change: whoever publishes these events must have one open.
/// </summary>
public class OrderEmailHandler(IOrderEmails emails, IRepository<OrderHistory> historyRepository)
    : IDomainEventHandler<OrderCreated>, IDomainEventHandler<OrderChanged>
{
    private readonly IOrderEmails _emails = emails;
    private readonly IRepository<OrderHistory> _historyRepository = historyRepository;

    public Task Handle(OrderCreated domainEvent, CancellationToken cancellationToken) => _emails.Placed(domainEvent.Order);

    public async Task Handle(OrderChanged domainEvent, CancellationToken cancellationToken)
    {
        if (domainEvent.NewStatus != OrderStatus.Canceled || domainEvent.OldStatus == OrderStatus.Canceled)
        {
            return;
        }

        var historyId = await _historyRepository.Query()
            .Where(x => x.OrderId == domainEvent.OrderId && x.NewStatus == OrderStatus.Canceled)
            .OrderByDescending(x => x.Id).Select(x => x.Id).FirstAsync(cancellationToken);
        await _emails.Canceled(domainEvent.OrderId, historyId);
    }
}
