using System;
using System.Collections.Generic;
using System.Linq;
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
/// Tells the headless storefronts (Next.js, Nuxt; <c>FrontStoreApi:StorefrontUrl</c>, several addresses separated by
/// <c>;</c>) which of their cached pages are out of date: collects the tags every host sends on
/// <see cref="StorefrontChanges.Channel"/> and posts them to <c>/api/revalidate</c> with the shared
/// <c>X-Storefront-Key</c>. Without the URL a storefront only refreshes by time.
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

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var urls = ReadUrls(_configuration[UrlSetting], out var invalid);
        foreach (var value in invalid)
        {
            _logger.LogError("{Setting} is not a URL: {Value}", UrlSetting, value);
        }

        if (urls.Count == 0)
        {
            return;
        }

        // One queue per storefront, so one that is down does not hold up the others.
        var storefronts = urls.Select(url => (Url: url, Changes: Channel.CreateUnbounded<string>())).ToList();
        await Task.WhenAll([
            Listen([.. storefronts.Select(x => x.Changes.Writer)], stoppingToken),
            .. storefronts.Select(x => Send(x.Url, x.Changes.Reader, stoppingToken))]);
    }

    /// <summary>The <c>/api/revalidate</c> addresses of a setting with one or more storefronts (separated by <c>;</c>, <c>,</c> or spaces).</summary>
    public static IReadOnlyList<Uri> ReadUrls(string setting, out IReadOnlyList<string> invalid)
    {
        var urls = new List<Uri>();
        var wrong = new List<string>();
        foreach (var value in (setting ?? "").Split([';', ',', ' '], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            if (!Uri.TryCreate(value.TrimEnd('/') + "/api/revalidate", UriKind.Absolute, out var url) || (url.Scheme != Uri.UriSchemeHttp && url.Scheme != Uri.UriSchemeHttps))
            {
                wrong.Add(value);
            }
            else if (!urls.Contains(url))
            {
                urls.Add(url);
            }
        }

        invalid = wrong;
        return urls;
    }

    private async Task Listen(ChannelWriter<string>[] storefronts, CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await using var connection = new NpgsqlConnection(_configuration.GetConnectionString("DefaultConnection"));
                await connection.OpenAsync(stoppingToken);
                connection.Notification += (_, e) => Tell(storefronts, e.Payload);
                await using (var listen = new NpgsqlCommand($"LISTEN {StorefrontChanges.Channel}", connection))
                {
                    await listen.ExecuteNonQueryAsync(stoppingToken);
                }

                // Whatever changed while nobody was listening.
                Tell(storefronts, StorefrontChanges.All);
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

    private async Task Send(Uri url, ChannelReader<string> changes, CancellationToken stoppingToken)
    {
        var tags = new HashSet<string>();
        var failing = false;
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                if (tags.Count == 0)
                {
                    Add(tags, await changes.ReadAsync(stoppingToken));
                }

                await Task.Delay(failing ? RetryAfter : CollectFor, stoppingToken);
                while (changes.TryRead(out var payload))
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

    private static void Tell(ChannelWriter<string>[] storefronts, string payload)
    {
        foreach (var storefront in storefronts)
        {
            storefront.TryWrite(payload);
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
