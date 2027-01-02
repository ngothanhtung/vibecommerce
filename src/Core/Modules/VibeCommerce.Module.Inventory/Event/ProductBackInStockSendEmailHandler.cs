using System;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using VibeCommerce.Infrastructure.Events;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Inventory.Services;

namespace VibeCommerce.Module.Inventory.Event;

public class ProductBackInStockSendEmailHandler(IStockSubscriptionService stockSubscriptionService, VibeDbContext db, ILogger<ProductBackInStockSendEmailHandler> logger)
    : IDomainEventHandler<ProductBackInStock>
{
    private readonly IStockSubscriptionService _stockSubscriptionService = stockSubscriptionService;
    private readonly VibeDbContext _db = db;
    private readonly ILogger _logger = logger;

    public async Task Handle(ProductBackInStock notification, CancellationToken cancellationToken)
    {
        try
        {
            await _stockSubscriptionService.ProductBackInStockSendNotificationsAsync(notification.ProductId);
        }
        catch (Exception ex) when (_db.Database.CurrentTransaction == null)
        {
            // The stock is saved already and must not look failed; the shoppers stay subscribed. Inside a larger transaction
            // the error goes on, because PostgreSQL would undo that transaction anyway.
            _logger.LogError(ex, "The back in stock emails of product {ProductId} could not be queued", notification.ProductId);
        }
    }
}
