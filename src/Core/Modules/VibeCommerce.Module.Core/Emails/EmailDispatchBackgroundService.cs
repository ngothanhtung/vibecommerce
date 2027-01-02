using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using VibeCommerce.Module.Core.Models;

namespace VibeCommerce.Module.Core.Emails;

/// <summary>
/// Sends the emails queued by every host (back office host only). Each lane has its own slots and never claims more than it has
/// free. When the host stops it claims nothing more and waits for the emails being sent.
/// </summary>
public class EmailDispatchBackgroundService(
    IEmailDispatcher dispatcher,
    EmailWorkerState state,
    IServiceScopeFactory scopeFactory,
    IConfiguration configuration,
    IOptions<EmailWorkerOptions> options,
    ILogger<EmailDispatchBackgroundService> logger) : BackgroundService
{
    private readonly IEmailDispatcher _dispatcher = dispatcher;
    private readonly EmailWorkerState _state = state;
    private readonly IServiceScopeFactory _scopeFactory = scopeFactory;
    private readonly IConfiguration _configuration = configuration;
    private readonly EmailWorkerOptions _options = options.Value;
    private readonly ILogger _logger = logger;

    protected override Task ExecuteAsync(CancellationToken stoppingToken) => Task.WhenAll(
        RunLane(EmailLane.Critical, _options.CriticalConcurrency, TimeSpan.FromMilliseconds(_options.CriticalPollMs), stoppingToken),
        RunLane(EmailLane.Transactional, _options.TransactionalConcurrency, TimeSpan.FromMilliseconds(_options.IdlePollMs), stoppingToken),
        RunRecovery(stoppingToken));

    private async Task RunLane(EmailLane lane, int slots, TimeSpan poll, CancellationToken stoppingToken)
    {
        var running = new HashSet<Task>();
        while (!stoppingToken.IsCancellationRequested)
        {
            running.RemoveWhere(x => x.IsCompleted);
            var (free, claimed) = (slots - running.Count, 0);
            try
            {
                if (free > 0 && await MaySend())
                {
                    claimed = await Start(lane, free, running, stoppingToken);
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                // Database restarting…: an exception leaving this method would stop the whole host.
                _logger.LogWarning(ex, "Looking for emails to send failed");
            }

            if (claimed == free && claimed > 0)
            {
                // There may be more: go on as soon as a slot is free.
                await Task.WhenAny([.. running, Delay(poll, stoppingToken)]);
            }
            else
            {
                await Delay(poll, stoppingToken);
            }
        }

        await Task.WhenAll(running);
    }

    private async Task<int> Start(EmailLane lane, int free, HashSet<Task> running, CancellationToken stoppingToken)
    {
        var allowed = _state.Take(lane, free, EmailQueueSettings.Read(_configuration).MaxPerMinute, DateTimeOffset.UtcNow);
        if (allowed == 0)
        {
            return 0;
        }

        IReadOnlyList<EmailLease> leases = [];
        try
        {
            leases = await _dispatcher.Claim(lane, allowed, stoppingToken);
        }
        finally
        {
            _state.Return(allowed - leases.Count);
        }

        foreach (var lease in leases)
        {
            running.Add(Send(lease));
        }

        return leases.Count;
    }

    private async Task Send(EmailLease lease)
    {
        // Lets the loop go on with the other slots at once.
        await Task.Yield();
        try
        {
            await _dispatcher.Send(lease);
        }
        catch (Exception ex)
        {
            // Not finished: recovery decides what becomes of it when the lease ends.
            _logger.LogError("Email {JobId} was left unfinished: {Error}", lease.JobId, ex.GetBaseException().GetType().Name);
        }
    }

    private async Task<bool> MaySend()
    {
        _state.LastRunOn = DateTimeOffset.UtcNow;
        if (_state.IsPaused(DateTimeOffset.UtcNow) || !EmailQueueSettings.Read(_configuration).WorkerEnabled)
        {
            return false;
        }

        using var scope = _scopeFactory.CreateScope();
        return scope.ServiceProvider.GetService<IEmailTransport>()?.IsConfigured == true;
    }

    private async Task RunRecovery(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await _dispatcher.Recover(stoppingToken);
                await ReportMissingSettings(stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogWarning(ex, "Looking after unfinished emails failed");
            }

            await Delay(TimeSpan.FromSeconds(_options.RecoverySeconds), stoppingToken);
        }
    }

    /// <summary>Emails wait because no mail server was set up: nothing else would tell.</summary>
    private async Task ReportMissingSettings(CancellationToken cancellationToken)
    {
        using var scope = _scopeFactory.CreateScope();
        if (scope.ServiceProvider.GetService<IEmailTransport>()?.IsConfigured != true
            && await scope.ServiceProvider.GetRequiredService<EmailQueueStatistics>().Due(cancellationToken) is var due and > 0)
        {
            await _dispatcher.Report(EmailProblem.NotConfigured, due);
        }
    }

    private static async Task Delay(TimeSpan time, CancellationToken cancellationToken)
    {
        try
        {
            await Task.Delay(time, cancellationToken);
        }
        catch (OperationCanceledException)
        {
            // Stopping: the loops end by themselves.
        }
    }
}
