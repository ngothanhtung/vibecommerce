using System;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace VibeCommerce.Module.Core.Services;

/// <summary>Sends the webhook deliveries of every host, a few at a time (back office host only).</summary>
public class WebhookDeliveryBackgroundService(IServiceScopeFactory scopeFactory, ILogger<WebhookDeliveryBackgroundService> logger) : BackgroundService
{
    private static readonly TimeSpan Interval = TimeSpan.FromSeconds(5);
    private const int Batch = 20;
    private const int AtOnce = 5;

    private readonly IServiceScopeFactory _scopeFactory = scopeFactory;
    private readonly ILogger _logger = logger;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            var sent = 0;
            try
            {
                sent = await SendDue(stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogWarning(ex, "Sending webhooks failed");
            }

            if (sent < Batch)
            {
                await Task.Delay(Interval, stoppingToken);
            }
        }
    }

    private async Task<int> SendDue(CancellationToken cancellationToken)
    {
        using var scope = _scopeFactory.CreateScope();
        var due = await scope.ServiceProvider.GetRequiredService<IWebhookSender>().Due(Batch, cancellationToken);
        await Parallel.ForEachAsync(due, new ParallelOptions { MaxDegreeOfParallelism = AtOnce, CancellationToken = cancellationToken }, async (id, token) =>
        {
            // One DbContext each.
            using var own = _scopeFactory.CreateScope();
            await own.ServiceProvider.GetRequiredService<IWebhookSender>().Send(id, token);
        });
        return due.Count;
    }
}
