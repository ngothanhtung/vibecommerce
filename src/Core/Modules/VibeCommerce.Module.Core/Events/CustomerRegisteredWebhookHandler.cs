using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using System.Linq;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Infrastructure.Events;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Core.Services;

namespace VibeCommerce.Module.Core.Events;

public class CustomerRegisteredWebhookHandler(IWebhookPublisher webhooks, IRepository<User> userRepository) : IDomainEventHandler<CustomerRegistered>
{
    private readonly IWebhookPublisher _webhooks = webhooks;
    private readonly IRepository<User> _userRepository = userRepository;

    public Task Handle(CustomerRegistered domainEvent, CancellationToken cancellationToken) =>
        _webhooks.Publish(WebhookEvents.CustomerRegistered, async () => await _userRepository.Query()
            .Where(x => x.Id == domainEvent.UserId)
            .Select(x => new { x.Id, x.FullName, x.Email, Phone = x.PhoneNumber, x.CreatedOn })
            .FirstOrDefaultAsync(cancellationToken));
}
