using System;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Module.Catalog.Models;
using VibeCommerce.Module.Core.Emails;
using VibeCommerce.Module.Core.Extensions;
using VibeCommerce.Module.Core.Services;
using VibeCommerce.Module.Inventory.Models;

namespace VibeCommerce.Module.Inventory.Services;

public class StockSubscriptionService(IRepository<ProductBackInStockSubscription> backInStockSubscriptionRepository, IEmailQueue emailQueue, IRepository<Product> productRepository,
    IMediaService mediaService, IWorkContext workContext, IConfiguration configuration) : IStockSubscriptionService
{
    private readonly IRepository<ProductBackInStockSubscription> _productBackInStockSubscriptionRepository = backInStockSubscriptionRepository;
    private readonly IRepository<Product> _productRepository = productRepository;
    private readonly IEmailQueue _emailQueue = emailQueue;
    private readonly IMediaService _mediaService = mediaService;
    private readonly IWorkContext _workContext = workContext;
    private readonly IConfiguration _configuration = configuration;

    /// <summary>The mail server is down: the rest would only make the stock change wait for more timeouts.</summary>
    private const int MaxFailuresInARow = 2;

    public async Task ProductBackInStockSendNotificationsAsync(long productId)
    {
        var subscriptions = await _productBackInStockSubscriptionRepository.Query().Where(o => o.ProductId == productId).ToListAsync();
        if (subscriptions.Count == 0)
        {
            return;
        }

        var product = await _productRepository.Query().Where(o => o.Id == productId).Include(o => o.ThumbnailImage).FirstOrDefaultAsync();

        // Links must point to the storefront even when stock is updated from the back office.
        var storefrontUrl = SiteAddress.Shop(_configuration) ?? "https://" + _workContext.GetCurrentHostName();
        var data = new BackInStockEmailData(product.Name, product.Price, EmailCurrency.Read(_configuration), $"{storefrontUrl}/{product.Slug}",
            product.ThumbnailImage == null ? null : new Uri(new Uri(storefrontUrl), _mediaService.GetThumbnailUrl(product.ThumbnailImage)).ToString());

        // Queued emails and the subscriptions they end are saved together. An email still sent directly must not fail the stock
        // change that brought the product back: who could not be told stays subscribed for the next time.
        var queued = _emailQueue.IsQueued(EmailTypes.BackInStock);
        using var transaction = queued ? _productBackInStockSubscriptionRepository.BeginTransaction() : null;
        var failures = 0;
        foreach (var subscription in subscriptions)
        {
            var sent = await _emailQueue.Send(new EmailRequest
            {
                Key = $"back-in-stock:{subscription.Id}:subscriber",
                Type = EmailTypes.BackInStock,
                RecipientEmail = subscription.CustomerEmail,
                BusinessType = "product",
                BusinessId = productId,
                Data = data
            });
            if (sent.Success || queued)
            {
                _productBackInStockSubscriptionRepository.Remove(subscription);
                failures = 0;
            }
            else if (++failures == MaxFailuresInARow)
            {
                break;
            }
        }

        await _productBackInStockSubscriptionRepository.SaveChangesAsync();
        if (transaction != null)
        {
            await transaction.CommitAsync();
        }
    }

    public async Task ProductBackInStockSubscribeAsync(long productId, string customerEmail)
    {
        var subscription = new ProductBackInStockSubscription
        {
            ProductId = productId,
            CustomerEmail = customerEmail
        };

        _productBackInStockSubscriptionRepository.Add(subscription);

        await _productBackInStockSubscriptionRepository.SaveChangesAsync();
    }
}
