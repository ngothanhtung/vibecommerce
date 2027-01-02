using System;
using System.Threading;
using System.Threading.Channels;
using System.Threading.Tasks;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Primitives;
using Npgsql;
using VibeCommerce.Module.Chat.Services;

namespace VibeCommerce.Module.Chat.Realtime;

/// <summary>
/// Listens for chat signals on a PostgreSQL connection of its own and delivers them one after the other, in the order they
/// were committed. After a lost connection the browsers are asked to load what they missed. Also closes every connection
/// when live chat is turned off.
/// </summary>
public sealed class ChatSignalListener(IConfiguration configuration, ChatDelivery delivery, ChatConnections connections, ILogger<ChatSignalListener> logger) : BackgroundService
{
    private static readonly TimeSpan LongestPause = TimeSpan.FromSeconds(10);

    private readonly IConfiguration _configuration = configuration;
    private readonly ChatDelivery _delivery = delivery;
    private readonly ChatConnections _connections = connections;
    private readonly ILogger<ChatSignalListener> _logger = logger;

    /// <summary>Null = signals may have been missed.</summary>
    private readonly Channel<ChatSignal> _signals = Channel.CreateUnbounded<ChatSignal>(new UnboundedChannelOptions { SingleReader = true });

    protected override Task ExecuteAsync(CancellationToken stoppingToken) => Task.WhenAll(Listen(stoppingToken), Deliver(stoppingToken), WatchSwitch(stoppingToken));

    private async Task Listen(CancellationToken stoppingToken)
    {
        // Without keep-alives a connection cut by a firewall would look silent for hours.
        var connectionString = new NpgsqlConnectionStringBuilder(_configuration.GetConnectionString("DefaultConnection"))
        {
            KeepAlive = 30, Pooling = false, ApplicationName = "vibecommerce-chat"
        }.ConnectionString;
        var pause = TimeSpan.Zero;
        var connectedBefore = false;
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await Task.Delay(pause, stoppingToken);
                await using var connection = new NpgsqlConnection(connectionString);
                connection.Notification += (_, e) =>
                {
                    if (ChatSignals.Read(e.Payload) is { } signal)
                    {
                        _signals.Writer.TryWrite(signal);
                    }
                };
                await connection.OpenAsync(stoppingToken);
                await using (var listen = new NpgsqlCommand($"LISTEN {ChatSignals.Channel}", connection))
                {
                    await listen.ExecuteNonQueryAsync(stoppingToken);
                }

                if (connectedBefore)
                {
                    _signals.Writer.TryWrite(null);
                }

                connectedBefore = true;
                pause = TimeSpan.Zero;
                _logger.LogInformation("Listening for chat signals on channel {Channel}", ChatSignals.Channel);
                while (!stoppingToken.IsCancellationRequested)
                {
                    await connection.WaitAsync(stoppingToken);
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception ex)
            {
                pause = pause == TimeSpan.Zero ? TimeSpan.FromSeconds(1) : TimeSpan.FromTicks(Math.Min(pause.Ticks * 2, LongestPause.Ticks));
                _logger.LogWarning(ex, "The chat listener lost its database connection; trying again in {Seconds} s", pause.TotalSeconds);
            }
        }
    }

    private async Task Deliver(CancellationToken stoppingToken)
    {
        try
        {
            await foreach (var signal in _signals.Reader.ReadAllAsync(stoppingToken))
            {
                await (signal == null ? _delivery.RequestResync() : _delivery.Deliver(signal));
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
        }
    }

    private async Task WatchSwitch(CancellationToken stoppingToken)
    {
        using var watch = ChangeToken.OnChange(_configuration.GetReloadToken, () =>
        {
            if (!ChatSettings.Read(_configuration).Enabled)
            {
                _connections.AbortAll();
            }
        });
        try
        {
            await Task.Delay(Timeout.Infinite, stoppingToken);
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
        }
    }
}
