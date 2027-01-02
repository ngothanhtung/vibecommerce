using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Linq.Expressions;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Query;
using Microsoft.Extensions.Configuration;
using VibeCommerce.Infrastructure;
using VibeCommerce.Infrastructure.Json;
using VibeCommerce.Infrastructure.Web.SmartTable;
using VibeCommerce.Module.Core.BackOffice.ViewModels;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Core.Emails;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Core.Services;

namespace VibeCommerce.Module.Core.BackOffice.Services;

/// <summary>
/// The email log. It never shows whole addresses or what an email said. Every change needs a reason, is kept with the email,
/// and only happens from the state it was meant for (<see cref="ResultErrors.Conflict"/> when that is over).
/// </summary>
public interface IEmailJobAdminService
{
    SmartTableResult<EmailJobItem> GetGrid(SmartTableParam param);

    Task<EmailJobDetail> Get(long id);

    Task<EmailQueueSummary> GetSummary();

    /// <summary>One more attempt for a failed email that is still of use.</summary>
    Task<Result<EmailJobActionResult>> Retry(long id, EmailJobActionForm form);

    /// <summary>Stops an email that still waits.</summary>
    Task<Result<EmailJobActionResult>> Cancel(long id, EmailJobActionForm form);

    /// <summary>Settles an email whose result is unknown.</summary>
    Task<Result<EmailJobActionResult>> Reconcile(long id, EmailJobReconcileForm form);

    /// <summary>Sends an email the mail server already took once more, as an email of its own.</summary>
    Task<Result<EmailJobActionResult>> Resend(long id, EmailJobActionForm form);
}

public class EmailJobAdminService(VibeDbContext dbContext, IBackOfficeContext context, IEmailQueue queue, EmailQueueStatistics statistics,
    EmailWorkerState worker, IConfiguration configuration) : IEmailJobAdminService
{
    public const string NeedsRequestId = "The request has no id. Reload the page and try again.";
    public const string NeedsReason = "Enter a reason.";
    public const string NeedsEvidence = "Write down how you found out.";
    public const string TooLong = "The text is too long.";
    public const string AccountLink = "Send a new invitation or password reset from the account instead.";
    public const string ContentGone = "This email is too old: its address and content were already deleted.";
    public const string AlreadyWaiting = "A copy of this email is already waiting to be sent.";

    private const int MaxReason = 500;
    private const int MaxEvidence = 1000;

    private static readonly EmailJobStatus[] Waiting = [EmailJobStatus.Pending, EmailJobStatus.Retrying];
    private static readonly EmailJobStatus[] Unfinished = [.. Waiting, EmailJobStatus.Claimed, EmailJobStatus.Sending];

    private static readonly Expression<Func<EmailJob, EmailJobItem>> ToItem = x => new EmailJobItem(x.Id, x.Type, x.Lane, x.Status, EmailPrivacy.Mask(x.RecipientEmail),
        x.Locale, x.BusinessType, x.BusinessId, x.AttemptCount, x.MaxAttempts, x.CreatedOn,
        x.Status == EmailJobStatus.Pending || x.Status == EmailJobStatus.Retrying ? x.AvailableOn : null, x.ExpiresOn, x.AcceptedOn, x.LastErrorCode);

    private readonly VibeDbContext _dbContext = dbContext;
    private readonly IBackOfficeContext _context = context;
    private readonly IEmailQueue _queue = queue;
    private readonly EmailQueueStatistics _statistics = statistics;
    private readonly EmailWorkerState _worker = worker;
    private readonly IConfiguration _configuration = configuration;

    public SmartTableResult<EmailJobItem> GetGrid(SmartTableParam param)
    {
        var filter = param.ReadFilter<EmailJobGridFilter>();
        var query = _dbContext.Set<EmailJob>().AsNoTracking();
        if (!string.IsNullOrWhiteSpace(filter.Search))
        {
            query = long.TryParse(filter.Search.Trim().TrimStart('#'), NumberStyles.None, CultureInfo.InvariantCulture, out var number)
                ? query.Where(x => x.BusinessId == number || x.Id == number)
                : query.Where(x => false);
        }

        if (filter.Status is { Count: > 0 })
        {
            var statuses = filter.Status.Select(x => (EmailJobStatus)x).ToList();
            query = query.Where(x => statuses.Contains(x.Status));
        }

        if (filter.Lane is { Count: > 0 })
        {
            var lanes = filter.Lane.Select(x => (EmailLane)x).ToList();
            query = query.Where(x => lanes.Contains(x.Lane));
        }

        if (filter.Type is { Count: > 0 })
        {
            query = query.Where(x => filter.Type.Contains(x.Type));
        }

        return query.WhereInDateRange(x => x.CreatedOn, filter.Created).ToSmartTableResult(param, ToItem);
    }

    public async Task<EmailJobDetail> Get(long id)
    {
        var query = _dbContext.Set<EmailJob>().AsNoTracking().Where(x => x.Id == id);
        var job = await query.Select(ToItem).FirstOrDefaultAsync();
        if (job == null)
        {
            return null;
        }

        var more = await query.Select(x => new { x.ParentId, x.CorrelationId, HasContent = x.Payload != null && x.RecipientEmail != null }).FirstAsync();
        var attempts = await _dbContext.Set<EmailAttempt>().Where(x => x.JobId == id).OrderBy(x => x.AttemptNo)
            .Select(x => new EmailAttemptItem(x.AttemptNo, x.StartedOn, x.FinishedOn, x.Outcome, x.Provider, x.ProviderMessageId, x.ErrorCode, x.SafeDetail, x.DurationMs))
            .ToListAsync();
        var users = _dbContext.Set<User>();
        var actions = await _dbContext.Set<EmailJobAction>().Where(x => x.JobId == id).OrderBy(x => x.Id)
            .Select(x => new EmailJobActionItem(x.Action, users.Where(u => u.Id == x.ActorId).Select(u => u.FullName).FirstOrDefault() ?? EmailPrivacy.Mask(x.ActorEmail),
                x.Reason, x.Evidence, x.NewJobId, x.CreatedOn))
            .ToListAsync();
        var canSendAgain = more.HasContent && !EmailTypes.IsAccountLink(job.Type);
        return new EmailJobDetail(job, more.ParentId, more.CorrelationId, attempts, actions,
            CanRetry: canSendAgain && job.Status == EmailJobStatus.Failed && (job.ExpiresOn == null || job.ExpiresOn > DateTimeOffset.UtcNow),
            CanCancel: Waiting.Contains(job.Status),
            CanReconcile: job.Status == EmailJobStatus.Unknown,
            CanResend: canSendAgain && job.Status == EmailJobStatus.Accepted);
    }

    public async Task<EmailQueueSummary> GetSummary() => new(await _statistics.Queued(), await _statistics.Due(), await _statistics.OldestDue(), await _statistics.Unknown(),
        EmailQueueSettings.Read(_configuration).WorkerEnabled, EmailSettings.Read(_configuration).IsComplete,
        _worker.LastRunOn, _worker.IsPaused(DateTimeOffset.UtcNow) ? _worker.PausedUntil : null);

    public Task<Result<EmailJobActionResult>> Retry(long id, EmailJobActionForm form) => Act(id, "retry", form, null, async (job, _) =>
    {
        if (CheckSendAgain(job) is { } error)
        {
            return Result.Fail<long?>(error);
        }

        return await Move(job, x => x.Status == EmailJobStatus.Failed && (x.ExpiresOn == null || x.ExpiresOn > DateTimeOffset.UtcNow), s => s
            .SetProperty(x => x.Status, EmailJobStatus.Retrying)
            .SetProperty(x => x.MaxAttempts, x => x.AttemptCount + 1)
            .SetProperty(x => x.AvailableOn, x => DateTimeOffset.UtcNow));
    });

    public Task<Result<EmailJobActionResult>> Cancel(long id, EmailJobActionForm form) => Act(id, "cancel", form, null, (job, _) =>
        Move(job, x => x.Status == EmailJobStatus.Pending || x.Status == EmailJobStatus.Retrying, s => s.SetProperty(x => x.Status, EmailJobStatus.Canceled)));

    public async Task<Result<EmailJobActionResult>> Reconcile(long id, EmailJobReconcileForm form)
    {
        if (string.IsNullOrWhiteSpace(form?.Evidence))
        {
            return Result.Fail<EmailJobActionResult>(NeedsEvidence);
        }

        return await Act(id, form.Accepted ? "accepted" : "failed", form, form.Evidence.Trim(), (job, _) =>
            Move(job, x => x.Status == EmailJobStatus.Unknown, s => s
                .SetProperty(x => x.Status, form.Accepted ? EmailJobStatus.Accepted : EmailJobStatus.Failed)
                .SetProperty(x => x.AcceptedOn, form.Accepted ? DateTimeOffset.UtcNow : null)));
    }

    public Task<Result<EmailJobActionResult>> Resend(long id, EmailJobActionForm form) => Act(id, "resend", form, null, async (job, actionId) =>
    {
        if (CheckSendAgain(job) is { } error)
        {
            return Result.Fail<long?>(error);
        }

        if (job.Status != EmailJobStatus.Accepted)
        {
            return Result.Fail<long?>(ResultErrors.Conflict);
        }

        // Two people with the same idea: one copy at a time.
        if (await _dbContext.Set<EmailJob>().AnyAsync(x => x.ParentId == job.Id && Unfinished.Contains(x.Status)))
        {
            return Result.Fail<long?>(AlreadyWaiting);
        }

        return Result.Ok<long?>((await _queue.Copy(job, $"resend:{job.Id}:{actionId}")).Id);
    });

    private static string CheckSendAgain(EmailJob job) =>
        EmailTypes.IsAccountLink(job.Type) ? AccountLink : job.Payload == null || job.RecipientEmail == null ? ContentGone : null;

    /// <summary>
    /// Runs one action in a transaction with its record. The locked row lets one action at a time through; the unique request id
    /// of the record gives a form sent twice the same answer.
    /// </summary>
    private async Task<Result<EmailJobActionResult>> Act(long id, string action, EmailJobActionForm form, string evidence, Func<EmailJob, long, Task<Result<long?>>> change)
    {
        var reason = form?.Reason?.Trim();
        if (string.IsNullOrEmpty(reason))
        {
            return Result.Fail<EmailJobActionResult>(NeedsReason);
        }

        if (form.RequestId == Guid.Empty)
        {
            return Result.Fail<EmailJobActionResult>(NeedsRequestId);
        }

        if (reason.Length > MaxReason || evidence?.Length > MaxEvidence)
        {
            return Result.Fail<EmailJobActionResult>(TooLong);
        }

        var actor = await _context.GetUser();
        var hash = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(VibeJson.Serialize(new { id, action, reason, evidence }))));
        using var transaction = await _dbContext.Database.BeginTransactionAsync();
        // First of all: a record written earlier would already share-lock the row, and two of those wait for each other forever.
        var job = (await _dbContext.Set<EmailJob>().FromSql($"""SELECT * FROM t_vibecommerce_core_email_jobs WHERE "Id" = {id} FOR UPDATE""").AsNoTracking().ToListAsync()).FirstOrDefault();
        if (job == null)
        {
            return Result.Fail<EmailJobActionResult>(ResultErrors.NotFound);
        }

        // People paste addresses into notes too.
        var ids = await _dbContext.Database.SqlQuery<long>($"""
            INSERT INTO t_vibecommerce_core_email_job_actions ("JobId", "Action", "ActorId", "ActorEmail", "Reason", "Evidence", "RequestId", "RequestHash", "CreatedOn")
            VALUES ({id}, {action}, {actor.Id}, {actor.Email}, {EmailPrivacy.MaskAll(reason, MaxReason)}, {EmailPrivacy.MaskAll(evidence, MaxEvidence)}, {form.RequestId}, {hash}, now())
            ON CONFLICT ("ActorId", "RequestId") DO NOTHING
            RETURNING "Id" AS "Value"
            """).ToListAsync();
        if (ids.Count == 0)
        {
            var earlier = await _dbContext.Set<EmailJobAction>().AsNoTracking().FirstAsync(x => x.ActorId == actor.Id && x.RequestId == form.RequestId);
            return earlier.RequestHash == hash
                ? Result.Ok(new EmailJobActionResult(earlier.NewJobId ?? earlier.JobId))
                : Result.Fail<EmailJobActionResult>(ResultErrors.Conflict);
        }

        var result = await change(job, ids[0]);
        if (!result.Success)
        {
            return Result.Fail<EmailJobActionResult>(result.Error);
        }

        if (result.Value is { } newJobId)
        {
            await _dbContext.Set<EmailJobAction>().Where(x => x.Id == ids[0]).ExecuteUpdateAsync(s => s.SetProperty(x => x.NewJobId, newJobId));
        }

        await transaction.CommitAsync();
        return Result.Ok(new EmailJobActionResult(result.Value ?? id));
    }

    private async Task<Result<long?>> Move(EmailJob job, Expression<Func<EmailJob, bool>> from, Action<UpdateSettersBuilder<EmailJob>> change)
    {
        var moved = await _dbContext.Set<EmailJob>().Where(x => x.Id == job.Id).Where(from).ExecuteUpdateAsync(s =>
        {
            change(s);
            s.SetProperty(x => x.LatestUpdatedOn, DateTimeOffset.UtcNow);
        });
        return moved == 1 ? Result.Ok<long?>(null) : Result.Fail<long?>(ResultErrors.Conflict);
    }
}
