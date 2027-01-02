using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Infrastructure.Events;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Core.Services;
using VibeCommerce.Module.Orders.Models;

namespace VibeCommerce.Module.Orders.Events;

/// <summary>An order a shopper placed online shows on the bell of the back office (not those staff made or sold at the counter).</summary>
public class OrderCreatedNotifyStaffHandler(IStaffNotifier notifier, IRepository<User> userRepository) : IDomainEventHandler<OrderCreated>
{
    private readonly IStaffNotifier _notifier = notifier;
    private readonly IRepository<User> _userRepository = userRepository;

    public async Task Handle(OrderCreated domainEvent, CancellationToken cancellationToken)
    {
        var order = domainEvent.Order;
        if (order.ParentId != null || order.Parent != null || order.SalesChannel != SalesChannel.Online || order.CreatedById != order.CustomerId)
        {
            return;
        }

        var customer = order.ShippingAddress?.ContactName
            ?? await _userRepository.Query().Where(x => x.Id == order.CustomerId).Select(x => x.FullName).FirstOrDefaultAsync(cancellationToken);
        await _notifier.Notify(StaffNotificationKinds.NewOrder, order.Id, new { Customer = customer, Total = order.OrderTotal });
    }
}
