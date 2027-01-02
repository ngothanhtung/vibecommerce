using System;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Core.Emails;
using VibeCommerce.Module.Core.Models;

namespace VibeCommerce.Module.Core.Services;

/// <summary>Every six hours (back office host only): deletes audit log rows older than <see cref="SecuritySettings.AuditLogRetentionDays"/> staff notifications older than 90 days, webhook deliveries older than 30 and old emails (<see cref="EmailQueueSettings"/>).</summary>
public class AuditLogCleanupBackgroundService(IServiceScopeFactory scopeFactory, IConfiguration configuration, ILogger<AuditLogCleanupBackgroundService> logger) : BackgroundService
{
    private static readonly TimeSpan Interval = TimeSpan.FromHours(6);

    private readonly IServiceScopeFactory _scopeFactory = scopeFactory;
    private readonly IConfiguration _configuration = configuration;
    private readonly ILogger _logger = logger;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await Task.Delay(TimeSpan.FromMinutes(2), stoppingToken);
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                var days = Math.Clamp(SecuritySettings.Read(_configuration).AuditLogRetentionDays, 30, 3650);
                var before = DateTimeOffset.UtcNow.AddDays(-days);
                using var scope = _scopeFactory.CreateScope();
                var deleted = await scope.ServiceProvider.GetRequiredService<VibeDbContext>().Set<AuditLog>()
                    .Where(x => x.CreatedOn < before).ExecuteDeleteAsync(stoppingToken);
                var oldNotifications = DateTimeOffset.UtcNow.AddDays(-90);
                await scope.ServiceProvider.GetRequiredService<VibeDbContext>().Set<StaffNotification>()
                    .Where(x => x.CreatedOn < oldNotifications).ExecuteDeleteAsync(stoppingToken);
                var oldDeliveries = DateTimeOffset.UtcNow.AddDays(-30);
                await scope.ServiceProvider.GetRequiredService<VibeDbContext>().Set<WebhookDelivery>()
                    .Where(x => x.CreatedOn < oldDeliveries).ExecuteDeleteAsync(stoppingToken);
                await scope.ServiceProvider.GetRequiredService<EmailQueueStatistics>().Clean(stoppingToken);
                if (deleted > 0)
                {
                    _logger.LogInformation("Deleted {Count} audit log entries older than {Days} days", deleted, days);
                }
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogWarning(ex, "Audit log cleanup failed");
            }

            await Task.Delay(Interval, stoppingToken);
        }
    }
}
