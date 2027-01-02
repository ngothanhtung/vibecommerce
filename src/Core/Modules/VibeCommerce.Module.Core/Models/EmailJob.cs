using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using VibeCommerce.Infrastructure.Models;

namespace VibeCommerce.Module.Core.Models;

/// <summary>
/// One email to one person. Written in the transaction of what it is about (<see cref="Emails.IEmailQueue"/>), so nothing is
/// sent for what was rolled back and nothing is forgotten; the back office host sends it. What it says was noted when it was
/// written; secrets (reset codes, gift card codes) are never kept here, only the id they are read by when it is sent.
/// </summary>
public class EmailJob : EntityBase
{
    /// <summary>What happened and to whom, e.g. <c>order:10001:placed:customer</c>: the same event makes one email.</summary>
    [Required]
    [StringLength(200)]
    public string IdempotencyKey { get; set; }

    /// <summary>The job staff sent again with this one.</summary>
    public long? ParentId { get; set; }

    /// <summary>One of <see cref="Emails.EmailTypes"/>.</summary>
    [Required]
    [StringLength(50)]
    public string Type { get; set; }

    public int TemplateVersion { get; set; }

    /// <summary>What it is about ("order", "shipment", "user"…), for the link and the filter of the email log.</summary>
    [StringLength(50)]
    public string BusinessType { get; set; }

    public long? BusinessId { get; set; }

    public EmailLane Lane { get; set; }

    /// <summary>Higher goes first inside its lane.</summary>
    public int Priority { get; set; }

    public long? RecipientUserId { get; set; }

    /// <summary>Null once the job is old (setting Emails.PayloadRetentionDays).</summary>
    [StringLength(256)]
    public string RecipientEmail { get; set; }

    /// <summary>Language it is written in, e.g. "vi-VN".</summary>
    [Required]
    [StringLength(20)]
    public string Locale { get; set; }

    /// <summary>JSON of the template's data; null once the job is old.</summary>
    public string Payload { get; set; }

    public EmailJobStatus Status { get; set; } = EmailJobStatus.Pending;

    public int AttemptCount { get; set; }

    public int MaxAttempts { get; set; }

    /// <summary>Not before this time.</summary>
    public DateTimeOffset AvailableOn { get; set; }

    /// <summary>Useless after this time (a reset link asked for an hour ago); null = always useful.</summary>
    public DateTimeOffset? ExpiresOn { get; set; }

    /// <summary>Whoever holds this may work on the job until <see cref="LeaseUntil"/>; all three are set or none.</summary>
    public Guid? LeaseToken { get; set; }

    public DateTimeOffset? LeaseUntil { get; set; }

    [StringLength(100)]
    public string WorkerId { get; set; }

    [StringLength(50)]
    public string Provider { get; set; }

    [StringLength(200)]
    public string ProviderMessageId { get; set; }

    [StringLength(100)]
    public string LastErrorCode { get; set; }

    /// <summary>Trace id of the request that wrote it.</summary>
    [StringLength(64)]
    public string CorrelationId { get; set; }

    public DateTimeOffset CreatedOn { get; set; }

    public DateTimeOffset LatestUpdatedOn { get; set; }

    public DateTimeOffset? AcceptedOn { get; set; }

    public IList<EmailAttempt> Attempts { get; protected set; } = [];

    /// <summary>The id the database gave a row that was not saved through the change tracker.</summary>
    internal void SavedAs(long id) => Id = id;
}

/// <summary>One try to hand the email to the mail server. Written before the server is called.</summary>
public class EmailAttempt : EntityBase
{
    public long JobId { get; set; }

    public EmailJob Job { get; set; }

    public int AttemptNo { get; set; }

    [StringLength(100)]
    public string WorkerId { get; set; }

    [StringLength(50)]
    public string Provider { get; set; }

    public DateTimeOffset StartedOn { get; set; }

    public DateTimeOffset? FinishedOn { get; set; }

    public EmailAttemptOutcome Outcome { get; set; } = EmailAttemptOutcome.Started;

    [StringLength(200)]
    public string ProviderMessageId { get; set; }

    [StringLength(100)]
    public string ErrorCode { get; set; }

    /// <summary>The mail server's answer without addresses.</summary>
    [StringLength(500)]
    public string SafeDetail { get; set; }

    public int? DurationMs { get; set; }
}

/// <summary>What staff did with a job in the email log.</summary>
public class EmailJobAction : EntityBase
{
    public long JobId { get; set; }

    public EmailJob Job { get; set; }

    /// <summary>The job made by "send again".</summary>
    public long? NewJobId { get; set; }

    [Required]
    [StringLength(20)]
    public string Action { get; set; }

    public long ActorId { get; set; }

    [StringLength(256)]
    public string ActorEmail { get; set; }

    [Required]
    [StringLength(500)]
    public string Reason { get; set; }

    /// <summary>How staff found out whether an email with an unknown result arrived.</summary>
    [StringLength(1000)]
    public string Evidence { get; set; }

    /// <summary>One per opened form: the same form sent twice acts once.</summary>
    public Guid RequestId { get; set; }

    [Required]
    [StringLength(64)]
    public string RequestHash { get; set; }

    public DateTimeOffset CreatedOn { get; set; }
}

public enum EmailJobStatus
{
    Pending = 10,

    /// <summary>Tried without success, tried again at <see cref="EmailJob.AvailableOn"/>.</summary>
    Retrying = 20,

    /// <summary>A worker has it; the mail server was not called yet.</summary>
    Claimed = 30,

    /// <summary>The mail server may have been called.</summary>
    Sending = 40,

    /// <summary>The mail server took it. Whether it reached the mailbox is not known.</summary>
    Accepted = 50,

    /// <summary>Refused for good, or every attempt failed.</summary>
    Failed = 60,

    /// <summary>Nobody knows whether the mail server took it: never sent again by itself.</summary>
    Unknown = 70,

    Expired = 80,

    Canceled = 90
}

/// <summary>Emails somebody is waiting for in front of a screen have their own workers.</summary>
public enum EmailLane
{
    Critical = 10,

    Transactional = 20
}

public enum EmailAttemptOutcome
{
    Started = 0,

    Accepted = 10,

    /// <summary>Not sent for sure; another attempt may succeed.</summary>
    Retry = 20,

    Rejected = 30,

    Unknown = 40
}
