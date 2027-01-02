using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Infrastructure.Json;
using VibeCommerce.Module.Core.Models;

namespace VibeCommerce.Module.Core.Services;

/// <summary>Kinds of <see cref="StaffNotification"/> and the permission that shows them.</summary>
public static class StaffNotificationKinds
{
    public const string NewOrder = "new-order";
    public const string ReturnRequest = "return-request";
    public const string ShipmentProblem = "shipment-problem";
    public const string LowStock = "low-stock";
    public const string WebhookFailed = "webhook-failed";

    /// <summary>Money came in for an order that was canceled before.</summary>
    public const string LatePayment = "late-payment";

    /// <summary>Emails are not going out, or nobody knows whether they did; the entity is the cause (<see cref="Emails.EmailProblem"/>).</summary>
    public const string EmailProblem = "email-problem";

    /// <summary>A customer waits in live chat; the entity is the conversation.</summary>
    public const string NewConversation = "new-conversation";

    /// <summary>Kind → permission (names of the back office's Permissions class).</summary>
    public static readonly IReadOnlyDictionary<string, string> Permissions = new Dictionary<string, string>
    {
        [NewOrder] = "orders.view",
        [ReturnRequest] = "returns.view",
        [ShipmentProblem] = "shipments.view",
        [LowStock] = "inventory.view",
        [WebhookFailed] = "integrations.manage",
        [LatePayment] = "orders.view",
        [EmailProblem] = "mail.view",
        [NewConversation] = "support.view"
    };
}

/// <summary>Tells staff about something through the bell of the back office. Called by whichever host the thing happens in.</summary>
public interface IStaffNotifier
{
    /// <summary>
    /// Adds a notification in the caller's transaction. With <paramref name="quietHours"/>, one about the same thing
    /// written in the last hours is enough.
    /// </summary>
    Task Notify(string kind, long entityId, object data, int quietHours = 0);
}

public class StaffNotifier(IRepository<StaffNotification> notificationRepository) : IStaffNotifier
{
    private readonly IRepository<StaffNotification> _notificationRepository = notificationRepository;

    public async Task Notify(string kind, long entityId, object data, int quietHours = 0)
    {
        if (!StaffNotificationKinds.Permissions.ContainsKey(kind))
        {
            throw new ArgumentException($"Unknown notification kind {kind}.", nameof(kind));
        }

        if (quietHours > 0)
        {
            var since = DateTimeOffset.UtcNow.AddHours(-quietHours);
            if (await _notificationRepository.Query().AnyAsync(x => x.Kind == kind && x.EntityId == entityId && x.CreatedOn > since))
            {
                return;
            }
        }

        _notificationRepository.Add(new StaffNotification { Kind = kind, EntityId = entityId, Data = JsonSerializer.Serialize(data, VibeJson.Web) });
        await _notificationRepository.SaveChangesAsync();
    }
}
