using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using VibeCommerce.Infrastructure.Models;

namespace VibeCommerce.Module.Core.Models;

/// <summary>An address of other software (accounting, ERP) told about events of the store by a signed POST request.</summary>
public class Webhook : EntityBase
{
    [Required]
    [StringLength(200)]
    public string Name { get; set; }

    [Required]
    [StringLength(2048)]
    public string Url { get; set; }

    /// <summary>Signs the requests (<see cref="Services.WebhookSignature"/>).</summary>
    [Required]
    [StringLength(100)]
    public string Secret { get; set; }

    /// <summary>Names of <see cref="Services.WebhookEvents"/>.</summary>
    public List<string> Events { get; set; } = [];

    public bool IsActive { get; set; } = true;

    public DateTimeOffset CreatedOn { get; set; } = DateTimeOffset.UtcNow;
}

/// <summary>
/// One event to send to one webhook. Written in the transaction of what happened, so nothing is announced that was rolled
/// back and nothing is forgotten; the back office host sends it and tries again when the receiver does not answer. Rows are
/// deleted after 30 days.
/// </summary>
public class WebhookDelivery : EntityBase
{
    public long WebhookId { get; set; }

    public Webhook Webhook { get; set; }

    /// <summary>The same for every webhook told about the event and for every attempt: receivers skip what they already have.</summary>
    public Guid EventId { get; set; }

    [Required]
    [StringLength(50)]
    public string Event { get; set; }

    /// <summary>The JSON body, as it is sent.</summary>
    [Required]
    public string Payload { get; set; }

    public WebhookDeliveryStatus Status { get; set; } = WebhookDeliveryStatus.Pending;

    public int Attempts { get; set; }

    public DateTimeOffset CreatedOn { get; set; } = DateTimeOffset.UtcNow;

    public DateTimeOffset NextAttemptOn { get; set; } = DateTimeOffset.UtcNow;

    public DateTimeOffset? LastAttemptOn { get; set; }

    /// <summary>HTTP status of the last answer; null = nobody answered.</summary>
    public int? ResponseStatus { get; set; }

    /// <summary>Why the last attempt failed: the error, or the beginning of the answer.</summary>
    [StringLength(500)]
    public string Error { get; set; }
}

public enum WebhookDeliveryStatus
{
    Pending = 10,

    Delivered = 20,

    /// <summary>Every attempt failed; staff can send it again.</summary>
    Failed = 30
}
