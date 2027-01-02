using System;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using VibeCommerce.Infrastructure.Events;
using VibeCommerce.Module.Chat.Realtime;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Core.Events;

namespace VibeCommerce.Module.Chat.BackOffice.Services;

/// <summary>
/// A staff member's rights or sessions changed: their chat connections end, and what they can no longer answer goes back to
/// the queue. A failure here never undoes the change itself; <see cref="ChatAccessBackgroundService"/> catches up.
/// </summary>
public class StaffAccessChatHandler(IServiceScopeFactory scopeFactory, ILogger<StaffAccessChatHandler> logger) : IDomainEventHandler<StaffAccessChanged>
{
    private readonly IServiceScopeFactory _scopeFactory = scopeFactory;
    private readonly ILogger<StaffAccessChatHandler> _logger = logger;

    public async Task Handle(StaffAccessChanged domainEvent, CancellationToken cancellationToken)
    {
        try
        {
            using var scope = _scopeFactory.CreateScope();
            await ChatSignals.Send(scope.ServiceProvider.GetRequiredService<VibeDbContext>(), ChatSignal.ForAccess(domainEvent.UserId));
            await scope.ServiceProvider.GetRequiredService<IChatAgentService>().ReleaseLost();
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Could not take the live chats of staff without access back to the queue");
        }
    }
}

/// <summary>
/// Every minute (back office host only): conversations of staff who may not answer any more, however they lost it, go back to
/// the queue.
/// </summary>
public class ChatAccessBackgroundService(IServiceScopeFactory scopeFactory, ILogger<ChatAccessBackgroundService> logger) : BackgroundService
{
    private static readonly TimeSpan Interval = TimeSpan.FromMinutes(1);

    private readonly IServiceScopeFactory _scopeFactory = scopeFactory;
    private readonly ILogger<ChatAccessBackgroundService> _logger = logger;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            await Task.Delay(Interval, stoppingToken);
            try
            {
                using var scope = _scopeFactory.CreateScope();
                var released = await scope.ServiceProvider.GetRequiredService<IChatAgentService>().ReleaseLost();
                if (released > 0)
                {
                    _logger.LogInformation("{Count} live chat(s) went back to the queue", released);
                }
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogWarning(ex, "Checking who is in charge of live chats failed");
            }
        }
    }
}
