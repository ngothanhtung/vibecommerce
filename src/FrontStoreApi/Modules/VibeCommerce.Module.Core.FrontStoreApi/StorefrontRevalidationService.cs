using System;
using System.Collections.Generic;
using System.Net.Http;
using System.Net.Http.Json;
using System.Threading;
using System.Threading.Channels;
using System.Threading.Tasks;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Npgsql;
using VibeCommerce.Infrastructure.Data;

namespace VibeCommerce.Module.Core.FrontStoreApi;

/// <summary>
/// Tells the headless storefront (Next.js at <c>FrontStoreApi:StorefrontUrl</c>) which of its cached pages are out of
/// date: collects the tags every host sends on <see cref="StorefrontChanges.Channel"/> and posts them to
/// <c>/api/revalidate</c> with the shared <c>X-Storefront-Key</c>. Without the URL the storefront only refreshes by time.
/// </summary>
public sealed class StorefrontRevalidationService(IConfiguration configuration, IHttpClientFactory httpClientFactory, ILogger<StorefrontRevalidationService> logger) : BackgroundService
{
    public const string UrlSetting = "FrontStoreApi:StorefrontUrl";

    /// <summary>Changes close together (a product with its photos, an import) go in one request, and this host has reloaded changed settings by then.</summary>
    private static readonly TimeSpan CollectFor = TimeSpan.FromSeconds(1);

    private static readonly TimeSpan RetryAfter = TimeSpan.FromSeconds(10);

    private readonly IConfiguration _configuration = configuration;
    private readonly IHttpClientFactory _httpClientFactory = httpClientFactory;
    private readonly ILogger<StorefrontRevalidationService> _logger = logger;
    private readonly Channel<string> _changes = Channel.CreateUnbounded<string>();

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var setting = _configuration[UrlSetting];
        if (string.IsNullOrWhiteSpace(setting))
        {
            return;
        }

        if (!Uri.TryCreate(setting.TrimEnd('/') + "/api/revalidate", UriKind.Absolute, out var url))
        {
            _logger.LogError("{Setting} is not a URL: {Value}", UrlSetting, setting);
            return;
        }

        await Task.WhenAll(Listen(stoppingToken), Send(url, stoppingToken));
    }

    private async Task Listen(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await using var connection = new NpgsqlConnection(_configuration.GetConnectionString("DefaultConnection"));
                await connection.OpenAsync(stoppingToken);
                connection.Notification += (_, e) => _changes.Writer.TryWrite(e.Payload);
                await using (var listen = new NpgsqlCommand($"LISTEN {StorefrontChanges.Channel}", connection))
                {
                    await listen.ExecuteNonQueryAsync(stoppingToken);
                }

                // Whatever changed while nobody was listening.
                _changes.Writer.TryWrite(StorefrontChanges.All);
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
                _logger.LogWarning(ex, "Listening for storefront changes failed; retrying");
                await Pause(RetryAfter, stoppingToken);
            }
        }
    }

    private async Task Send(Uri url, CancellationToken stoppingToken)
    {
        var tags = new HashSet<string>();
        var failing = false;
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                if (tags.Count == 0)
                {
                    Add(tags, await _changes.Reader.ReadAsync(stoppingToken));
                }

                await Task.Delay(failing ? RetryAfter : CollectFor, stoppingToken);
                while (_changes.Reader.TryRead(out var payload))
                {
                    Add(tags, payload);
                }

                using var request = new HttpRequestMessage(HttpMethod.Post, url)
                {
                    Content = JsonContent.Create(new { tags = tags.Contains(StorefrontChanges.All) ? [StorefrontChanges.All] : tags })
                };
                if (_configuration[StorefrontServerMiddleware.KeySetting] is { Length: > 0 } key)
                {
                    request.Headers.Add(StorefrontServerMiddleware.KeyHeader, key);
                }

                using var client = _httpClientFactory.CreateClient();
                client.Timeout = TimeSpan.FromSeconds(15);
                using var response = await client.SendAsync(request, stoppingToken);
                response.EnsureSuccessStatusCode();
                _logger.LogDebug("Storefront told to refresh {Tags}", string.Join(", ", tags));
                tags.Clear();
                failing = false;
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception ex)
            {
                // The tags are kept and sent with the next try; only the first failure of a series is worth a line.
                if (!failing)
                {
                    _logger.LogWarning("The storefront at {Url} did not take the changes ({Error}); trying again every {Seconds} s", url, ex.Message, RetryAfter.TotalSeconds);
                }

                failing = true;
            }
        }
    }

    private static void Add(HashSet<string> tags, string payload) =>
        tags.UnionWith(payload.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries));

    private static async Task Pause(TimeSpan time, CancellationToken stoppingToken)
    {
        try
        {
            await Task.Delay(time, stoppingToken);
        }
        catch (OperationCanceledException)
        {
            // Stopping: the loop ends.
        }
    }
}
