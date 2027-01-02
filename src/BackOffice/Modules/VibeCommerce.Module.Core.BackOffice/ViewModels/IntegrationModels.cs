using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using VibeCommerce.Module.Core.Models;

namespace VibeCommerce.Module.Core.BackOffice.ViewModels;

/// <param name="Start">First characters of the key.</param>
/// <param name="Permissions">What was given to the key; it can use those its owner still holds.</param>
/// <param name="IsUsable">False when it expired or its owner's account is off.</param>
/// <param name="CanEdit">Only the owner edits a key.</param>
public record ApiKeyItem(long Id, string Name, string Start, IList<string> Permissions, string Owner, DateTimeOffset CreatedOn, DateTimeOffset? ExpiresOn,
    DateTimeOffset? LastUsedOn, string LastUsedIp, bool IsUsable, bool CanEdit);

public class ApiKeyForm
{
    [Required(ErrorMessage = "Enter a name for the key.")]
    [StringLength(200)]
    public string Name { get; set; }

    public IList<string> Permissions { get; set; } = [];

    /// <summary>Null = never.</summary>
    public DateTimeOffset? ExpiresOn { get; set; }
}

/// <param name="Key">The whole key, shown only this once.</param>
public record ApiKeyCreated(long Id, string Key);

/// <param name="LastStatus">How the newest delivery went; null = nothing sent yet.</param>
public record WebhookItem(long Id, string Name, string Url, IList<string> Events, bool IsActive, DateTimeOffset CreatedOn,
    WebhookDeliveryStatus? LastStatus, DateTimeOffset? LastDeliveryOn, int FailedCount);

public class WebhookForm
{
    [Required(ErrorMessage = "Enter a name for the webhook.")]
    [StringLength(200)]
    public string Name { get; set; }

    [Required(ErrorMessage = "Enter the receiving address.")]
    [StringLength(2048)]
    public string Url { get; set; }

    public IList<string> Events { get; set; } = [];

    public bool IsActive { get; set; } = true;
}

/// <param name="Secret">Signs the requests; shown only this once.</param>
public record WebhookSecret(long Id, string Secret);

public record WebhookDeliveryItem(long Id, Guid EventId, string Event, WebhookDeliveryStatus Status, int Attempts, DateTimeOffset CreatedOn,
    DateTimeOffset? LastAttemptOn, DateTimeOffset? NextAttemptOn, int? ResponseStatus, string Error);

/// <param name="Payload">The JSON body that is sent.</param>
public record WebhookDeliveryDetail(WebhookDeliveryItem Delivery, string Payload);

/// <summary>Filters of a webhook's deliveries.</summary>
public class WebhookDeliveryFilter
{
    public List<int> Status { get; set; }

    public List<string> Event { get; set; }
}
