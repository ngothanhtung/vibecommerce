using System;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using VibeCommerce.Infrastructure;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Core.Emails;
using VibeCommerce.Module.Core.Models;

namespace VibeCommerce.Module.Inventory.Services;

/// <summary>
/// Back office host only. Every hour: recomputes sellable quantities that drifted (they are derived figures). Once a day
/// (from 7:00 store time): emails <see cref="InventorySettings.AlertEmail"/> the low-stock list and the problems the
/// checks found, when there are any.
/// </summary>
public class InventoryMonitorBackgroundService(IServiceScopeFactory scopeFactory, IConfiguration configuration, ILogger<InventoryMonitorBackgroundService> logger) : BackgroundService
{
    private static readonly TimeSpan Interval = TimeSpan.FromHours(1);

    private readonly IServiceScopeFactory _scopeFactory = scopeFactory;
    private readonly IConfiguration _configuration = configuration;
    private readonly ILogger _logger = logger;
    private DateTime? _lastDigest;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await Task.Delay(TimeSpan.FromMinutes(3), stoppingToken);
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var scope = _scopeFactory.CreateScope();
                var monitor = scope.ServiceProvider.GetRequiredService<IInventoryMonitor>();
                var fixedCount = await monitor.FixAvailability();
                if (fixedCount > 0)
                {
                    _logger.LogWarning("Recomputed the sellable quantity of {Count} product(s) that did not match their warehouses", fixedCount);
                }

                var now = DateTimeOffset.UtcNow.ToStoreTime();
                var settings = InventorySettings.Read(_configuration);
                if (!string.IsNullOrWhiteSpace(settings.AlertEmail) && now.Hour >= 7 && _lastDigest != now.Date)
                {
                    _lastDigest = now.Date;
                    await SendDigest(scope.ServiceProvider, monitor, settings.AlertEmail, now.Date);
                }
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogWarning(ex, "Inventory monitoring failed");
            }

            await Task.Delay(Interval, stoppingToken);
        }
    }

    private static async Task SendDigest(IServiceProvider services, IInventoryMonitor monitor, string email, DateTime day)
    {
        var key = $"stock-alert:{day:yyyy-MM-dd}:store";
        // Restarted after today's email was queued: the figures may differ by now, one email a day is enough.
        if (await services.GetRequiredService<VibeDbContext>().Set<EmailJob>().AnyAsync(x => x.IdempotencyKey == key))
        {
            return;
        }

        var lowStock = await monitor.GetLowStock();
        var issues = await monitor.Check();
        if (lowStock.Count == 0 && issues.Count == 0)
        {
            return;
        }

        await services.GetRequiredService<IEmailQueue>().Send(new EmailRequest
        {
            Key = key,
            Type = EmailTypes.StockAlert,
            RecipientEmail = email,
            Locale = GlobalConfiguration.DefaultCulture,
            BusinessType = "inventory",
            Data = StockAlertEmailData.From(lowStock, issues)
        });
    }
}
