using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Infrastructure.Json;
using VibeCommerce.Module.Core.Models;

namespace VibeCommerce.Module.Core.Services;

/// <summary>Events other software can be told about.</summary>
public static class WebhookEvents
{
    public const string OrderCreated = "order.created";

    /// <summary>The order moved to another status (paid, shipped, complete, canceled…), or its lines or addresses were edited.</summary>
    public const string OrderUpdated = "order.updated";

    /// <summary>Money was given back, fully or partly.</summary>
    public const string OrderRefunded = "order.refunded";

    public const string ShipmentCreated = "shipment.created";

    /// <summary>The shipment moved to another status (in transit, delivered, returned…).</summary>
    public const string ShipmentUpdated = "shipment.updated";

    /// <summary>A shopper created an account.</summary>
    public const string CustomerRegistered = "customer.registered";

    /// <summary>What can be sold of a product fell to its reorder level, or to nothing.</summary>
    public const string StockLow = "stock.low";

    /// <summary>Sent by the "send a test" button only.</summary>
    public const string Ping = "ping";

    public static readonly string[] All = [OrderCreated, OrderUpdated, OrderRefunded, ShipmentCreated, ShipmentUpdated, CustomerRegistered, StockLow];
}

/// <summary>
/// The signature header of a webhook request: <c>t={unix time},v1={hex}</c>, where the hex is HMAC-SHA256 of
/// <c>{t}.{body}</c> with the webhook's secret. Receivers compute it again and compare, and refuse old times.
/// </summary>
public static class WebhookSignature
{
    public const string Header = "X-Vibe-Signature";
    public const string EventHeader = "X-Vibe-Event";
    public const string IdHeader = "X-Vibe-Event-Id";

    public static string Sign(string secret, string body, DateTimeOffset now)
    {
        var time = now.ToUnixTimeSeconds();
        var hash = HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret), Encoding.UTF8.GetBytes($"{time}.{body}"));
        return $"t={time},v1={Convert.ToHexStringLower(hash)}";
    }
}

/// <summary>Announces what happened to the webhooks that asked for it. Called by whichever host it happens in.</summary>
public interface IWebhookPublisher
{
    /// <summary>
    /// Writes the deliveries in the caller's transaction; the back office host sends them. <paramref name="data"/> is only
    /// asked for when a webhook wants the event; null = nothing to announce after all.
    /// </summary>
    Task Publish(string eventName, Func<Task<object>> data);
}

public class WebhookPublisher(IRepository<Webhook> webhookRepository, IRepository<WebhookDelivery> deliveryRepository) : IWebhookPublisher
{
    private readonly IRepository<Webhook> _webhookRepository = webhookRepository;
    private readonly IRepository<WebhookDelivery> _deliveryRepository = deliveryRepository;

    public async Task Publish(string eventName, Func<Task<object>> data)
    {
        // A handful of rows at most; reading them each time keeps every host in step with the back office.
        var active = await _webhookRepository.Query().Where(x => x.IsActive).Select(x => new { x.Id, x.Events }).ToListAsync();
        var webhookIds = active.Where(x => x.Events.Contains(eventName)).Select(x => x.Id).ToList();
        if (webhookIds.Count == 0 || await data() is not { } content)
        {
            return;
        }

        foreach (var delivery in Deliveries(eventName, content, webhookIds))
        {
            _deliveryRepository.Add(delivery);
        }

        await _deliveryRepository.SaveChangesAsync();
    }

    /// <summary>One delivery per webhook of the same event.</summary>
    public static IEnumerable<WebhookDelivery> Deliveries(string eventName, object data, IEnumerable<long> webhookIds)
    {
        var (id, now) = (Guid.NewGuid(), DateTimeOffset.UtcNow);
        var payload = System.Text.Json.JsonSerializer.Serialize(new { Id = id, Event = eventName, CreatedOn = now, Data = data }, VibeJson.Web);
        return webhookIds.Select(webhookId => new WebhookDelivery { WebhookId = webhookId, EventId = id, Event = eventName, Payload = payload, CreatedOn = now, NextAttemptOn = now });
    }
}
