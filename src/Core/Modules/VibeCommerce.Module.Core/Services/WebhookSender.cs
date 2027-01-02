using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Module.Core.Models;

namespace VibeCommerce.Module.Core.Services;

/// <summary>Sends webhook deliveries and plans the next attempt.</summary>
public interface IWebhookSender
{
    /// <summary>Deliveries waiting for their time now, oldest first.</summary>
    Task<IReadOnlyList<long>> Due(int count, CancellationToken cancellationToken = default);

    /// <summary>Sends one delivery now, unless another process is already on it. Returns whether the receiver took it; null = not sent.</summary>
    Task<bool?> Send(long deliveryId, CancellationToken cancellationToken = default);
}

public class WebhookSender(IRepository<WebhookDelivery> deliveryRepository, IHttpClientFactory httpClientFactory, IStaffNotifier notifier) : IWebhookSender
{
    public const string HttpClientName = "webhooks";

    /// <summary>Waiting time after each failed attempt; after the last one the delivery has failed. About two days in all.</summary>
    public static readonly TimeSpan[] Retries =
        [TimeSpan.FromMinutes(1), TimeSpan.FromMinutes(5), TimeSpan.FromMinutes(30), TimeSpan.FromHours(2), TimeSpan.FromHours(6), TimeSpan.FromHours(12), TimeSpan.FromHours(24)];

    /// <summary>Longer than an attempt takes: a delivery whose process stopped half-way is picked up again after this.</summary>
    private static readonly TimeSpan Claim = TimeSpan.FromMinutes(2);

    private readonly IRepository<WebhookDelivery> _deliveryRepository = deliveryRepository;
    private readonly IHttpClientFactory _httpClientFactory = httpClientFactory;
    private readonly IStaffNotifier _notifier = notifier;

    public async Task<IReadOnlyList<long>> Due(int count, CancellationToken cancellationToken = default)
    {
        var now = DateTimeOffset.UtcNow;
        return await _deliveryRepository.Query()
            .Where(x => x.Status == WebhookDeliveryStatus.Pending && x.NextAttemptOn <= now && x.Webhook.IsActive)
            .OrderBy(x => x.NextAttemptOn).ThenBy(x => x.Id)
            .Select(x => x.Id).Take(count).ToListAsync(cancellationToken);
    }

    public async Task<bool?> Send(long deliveryId, CancellationToken cancellationToken = default)
    {
        var now = DateTimeOffset.UtcNow;
        var until = now + Claim;
        var claimed = await _deliveryRepository.Query()
            .Where(x => x.Id == deliveryId && x.Status == WebhookDeliveryStatus.Pending && x.NextAttemptOn <= now)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.NextAttemptOn, until), cancellationToken);
        if (claimed == 0)
        {
            return null;
        }

        var delivery = await _deliveryRepository.Query().Include(x => x.Webhook).FirstAsync(x => x.Id == deliveryId, cancellationToken);
        // The row may have been loaded before the claim.
        delivery.NextAttemptOn = until;
        var (status, error) = await Post(delivery, cancellationToken);
        delivery.Attempts++;
        delivery.LastAttemptOn = DateTimeOffset.UtcNow;
        delivery.ResponseStatus = status;
        delivery.Error = error is { Length: > 500 } ? error[..500] : error;
        if (error == null)
        {
            delivery.Status = WebhookDeliveryStatus.Delivered;
        }
        else if (delivery.Event == WebhookEvents.Ping || delivery.Attempts > Retries.Length)
        {
            delivery.Status = WebhookDeliveryStatus.Failed;
        }
        else
        {
            delivery.NextAttemptOn = delivery.LastAttemptOn.Value + Retries[delivery.Attempts - 1];
        }

        await _deliveryRepository.SaveChangesAsync();
        if (delivery.Status == WebhookDeliveryStatus.Failed && delivery.Event != WebhookEvents.Ping)
        {
            await _notifier.Notify(StaffNotificationKinds.WebhookFailed, delivery.WebhookId, new { delivery.Webhook.Name, delivery.Event, delivery.ResponseStatus }, quietHours: 24);
        }

        return error == null;
    }

    /// <summary>The HTTP status, and null when the receiver took it, else why not.</summary>
    private async Task<(int? Status, string Error)> Post(WebhookDelivery delivery, CancellationToken cancellationToken)
    {
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, delivery.Webhook.Url) { Content = new StringContent(delivery.Payload, Encoding.UTF8, "application/json") };
            request.Headers.TryAddWithoutValidation("User-Agent", "VibeCommerce-Webhooks/1.0");
            request.Headers.TryAddWithoutValidation(WebhookSignature.EventHeader, delivery.Event);
            request.Headers.TryAddWithoutValidation(WebhookSignature.IdHeader, delivery.EventId.ToString());
            request.Headers.TryAddWithoutValidation(WebhookSignature.Header, WebhookSignature.Sign(delivery.Webhook.Secret, delivery.Payload, DateTimeOffset.UtcNow));
            using var response = await _httpClientFactory.CreateClient(HttpClientName).SendAsync(request, HttpCompletionOption.ResponseHeadersRead, cancellationToken);
            var status = (int)response.StatusCode;
            return response.IsSuccessStatusCode ? (status, null) : (status, await Beginning(response, cancellationToken));
        }
        catch (Exception ex) when (!cancellationToken.IsCancellationRequested && ex is HttpRequestException or OperationCanceledException or IOException or InvalidOperationException or UriFormatException)
        {
            return (null, ex is OperationCanceledException ? "No answer in time." : ex.GetBaseException().Message);
        }
    }

    private static async Task<string> Beginning(HttpResponseMessage response, CancellationToken cancellationToken)
    {
        var buffer = new byte[2048];
        await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
        var length = await stream.ReadAtLeastAsync(buffer, buffer.Length, throwOnEndOfStream: false, cancellationToken);
        // PostgreSQL text cannot hold NUL characters.
        var text = Encoding.UTF8.GetString(buffer, 0, length).Replace("\0", "").Trim();
        return text.Length > 0 ? text : $"HTTP {(int)response.StatusCode}";
    }

    /// <summary>
    /// The connection of webhook requests: redirects are not followed, and link-local addresses (the metadata service of cloud
    /// servers) are out of reach. Private addresses are allowed: accounting software often runs next to the store.
    /// </summary>
    public static SocketsHttpHandler Handler() => new()
    {
        AllowAutoRedirect = false,
        UseCookies = false,
        PooledConnectionLifetime = TimeSpan.FromMinutes(2),
        ConnectTimeout = TimeSpan.FromSeconds(5),
        ConnectCallback = async (context, cancellationToken) =>
        {
            var addresses = (await Dns.GetHostAddressesAsync(context.DnsEndPoint.Host, cancellationToken)).Where(x => !IsLinkLocal(x)).ToArray();
            if (addresses.Length == 0)
            {
                throw new HttpRequestException("This address cannot be used.");
            }

            var socket = new Socket(SocketType.Stream, ProtocolType.Tcp) { NoDelay = true };
            try
            {
                await socket.ConnectAsync(addresses, context.DnsEndPoint.Port, cancellationToken);
                return new NetworkStream(socket, ownsSocket: true);
            }
            catch
            {
                socket.Dispose();
                throw;
            }
        }
    };

    private static bool IsLinkLocal(IPAddress address)
    {
        var ip = address.IsIPv4MappedToIPv6 ? address.MapToIPv4() : address;
        return ip.IsIPv6LinkLocal || (ip.AddressFamily == AddressFamily.InterNetwork && ip.GetAddressBytes() is [169, 254, ..]);
    }
}
