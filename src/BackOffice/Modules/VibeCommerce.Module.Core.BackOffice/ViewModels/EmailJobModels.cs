using System;
using System.Collections.Generic;
using VibeCommerce.Module.Core.Models;

namespace VibeCommerce.Module.Core.BackOffice.ViewModels;

/// <param name="Recipient">Masked address.</param>
/// <param name="BusinessType">What it is about: "order", "shipment", "user", "gift-card", "product", "affiliate", "inventory" or null.</param>
/// <param name="NextAttemptOn">Null when it is not waiting.</param>
public record EmailJobItem(long Id, string Type, EmailLane Lane, EmailJobStatus Status, string Recipient, string Locale, string BusinessType, long? BusinessId,
    int AttemptCount, int MaxAttempts, DateTimeOffset CreatedOn, DateTimeOffset? NextAttemptOn, DateTimeOffset? ExpiresOn, DateTimeOffset? AcceptedOn, string ErrorCode);

/// <param name="ErrorCode">Null while it went well.</param>
/// <param name="Detail">The mail server's answer, addresses masked.</param>
public record EmailAttemptItem(int AttemptNo, DateTimeOffset StartedOn, DateTimeOffset? FinishedOn, EmailAttemptOutcome Outcome, string Provider,
    string ProviderMessageId, string ErrorCode, string Detail, int? DurationMs);

/// <param name="Action">"retry", "cancel", "accepted", "failed" or "resend".</param>
/// <param name="Actor">Name of the staff member.</param>
/// <param name="NewJobId">The email made by "resend".</param>
public record EmailJobActionItem(string Action, string Actor, string Reason, string Evidence, long? NewJobId, DateTimeOffset CreatedOn);

/// <param name="ParentId">The email this one is a copy of.</param>
/// <param name="TraceId">Of the request that wrote it, as in the logs.</param>
public record EmailJobDetail(EmailJobItem Job, long? ParentId, string TraceId, IList<EmailAttemptItem> Attempts, IList<EmailJobActionItem> Actions,
    bool CanRetry, bool CanCancel, bool CanReconcile, bool CanResend);

/// <param name="Waiting">Emails not sent yet, also those planned for later.</param>
/// <param name="Due">Of them, the ones that could be sent right now.</param>
/// <param name="OldestDueOn">Since when the email waiting longest could have been sent.</param>
/// <param name="Unknown">Emails somebody has to settle.</param>
/// <param name="WorkerEnabled">The store's switch for sending.</param>
/// <param name="IsConfigured">A mail server is set up.</param>
/// <param name="LastRunOn">When the worker last looked for emails; null = not since the back office started.</param>
/// <param name="PausedUntil">The mail server refused the sign-in: nothing is sent until then.</param>
public record EmailQueueSummary(int Waiting, int Due, DateTimeOffset? OldestDueOn, int Unknown, bool WorkerEnabled, bool IsConfigured,
    DateTimeOffset? LastRunOn, DateTimeOffset? PausedUntil);

/// <param name="JobId">The email to look at: the new one after "resend", else the same.</param>
public record EmailJobActionResult(long JobId);

public class EmailJobActionForm
{
    /// <summary>Made once per opened form: the same form sent twice acts once.</summary>
    public Guid RequestId { get; set; }

    public string Reason { get; set; }
}

public class EmailJobReconcileForm : EmailJobActionForm
{
    /// <summary>True = the mail server took it, false = it did not.</summary>
    public bool Accepted { get; set; }

    /// <summary>How that was found out.</summary>
    public string Evidence { get; set; }
}

public class EmailJobGridFilter
{
    /// <summary>Number of an order, shipment… or of the email itself.</summary>
    public string Search { get; set; }

    public List<int> Status { get; set; }

    public List<int> Lane { get; set; }

    public List<string> Type { get; set; }

    public string Created { get; set; }
}
