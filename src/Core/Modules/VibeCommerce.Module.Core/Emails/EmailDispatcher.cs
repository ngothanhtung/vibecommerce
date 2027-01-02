using System;
using System.Collections.Generic;
using System.Data.Common;
using System.Diagnostics;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Core.Services;

namespace VibeCommerce.Module.Core.Emails;

/// <summary>An email this worker holds until its lease ends.</summary>
public sealed record EmailLease(long JobId, Guid Token);

/// <summary>What the bell of the back office says about the queue; its entity id, so each cause is quiet on its own.</summary>
public enum EmailProblem
{
    UnknownResult = 1,
    NotConfigured = 2,
    NotAuthenticated = 3,
    CriticalLate = 4
}

/// <summary>
/// Sends the queued emails. Any number of workers can run at once: a job belongs to who claimed it (a lease in the database),
/// and the mail server is only called after "sending" was saved. So a crash can leave an email unsent or its result unknown,
/// but never sends it twice by itself.
/// </summary>
public interface IEmailDispatcher
{
    /// <summary>Claims up to <paramref name="count"/> emails that are due.</summary>
    Task<IReadOnlyList<EmailLease>> Claim(EmailLane lane, int count, CancellationToken cancellationToken = default);

    /// <summary>Writes and sends a claimed email and saves what became of it. The mail server's failures are saved, not thrown.</summary>
    Task Send(EmailLease lease);

    /// <summary>Looks after what was left behind: expired emails, and those of workers that died.</summary>
    Task Recover(CancellationToken cancellationToken = default);

    /// <summary>Puts a problem of the queue on the bell, at most once a day per cause.</summary>
    Task Report(EmailProblem problem, int count = 0);
}

public class EmailDispatcher(
    IServiceScopeFactory scopeFactory,
    EmailWorkerState state,
    IOptions<EmailWorkerOptions> options,
    ILogger<EmailDispatcher> logger) : IEmailDispatcher
{
    private static readonly TimeSpan PauseAfterRefusedSignIn = TimeSpan.FromMinutes(5);
    private static readonly TimeSpan CriticalLateAfter = TimeSpan.FromMinutes(5);

    /// <summary>Saving the result is tried again this long: once the mail server was called, forgetting its answer is the worst case.</summary>
    private static readonly TimeSpan[] SaveRetries = [TimeSpan.FromMilliseconds(200), TimeSpan.FromSeconds(1), TimeSpan.FromSeconds(3), TimeSpan.FromSeconds(10)];

    private readonly IServiceScopeFactory _scopeFactory = scopeFactory;
    private readonly EmailWorkerState _state = state;
    private readonly EmailWorkerOptions _options = options.Value;
    private readonly ILogger _logger = logger;

    public async Task<IReadOnlyList<EmailLease>> Claim(EmailLane lane, int count, CancellationToken cancellationToken = default)
    {
        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VibeDbContext>();
        var lease = TimeSpan.FromSeconds(_options.LeaseSeconds);
        // SKIP LOCKED: workers asking together get different jobs instead of waiting for each other.
        return await db.Database.SqlQuery<EmailLease>($"""
            WITH picked AS (
                SELECT "Id"
                FROM t_vibecommerce_core_email_jobs
                WHERE "Lane" = {(int)lane}
                  AND "Status" IN (10, 20)
                  AND "AvailableOn" <= now()
                  AND ("ExpiresOn" IS NULL OR "ExpiresOn" > now())
                  AND "AttemptCount" < "MaxAttempts"
                ORDER BY "Priority" DESC, "AvailableOn", "Id"
                LIMIT {count}
                FOR UPDATE SKIP LOCKED
            )
            UPDATE t_vibecommerce_core_email_jobs AS j
            SET "Status" = 30,
                "LeaseToken" = gen_random_uuid(),
                "LeaseUntil" = now() + {lease},
                "WorkerId" = {_state.WorkerId},
                "LatestUpdatedOn" = now()
            FROM picked
            WHERE j."Id" = picked."Id"
            RETURNING j."Id" AS "JobId", j."LeaseToken" AS "Token"
            """).ToListAsync(cancellationToken);
    }

    public async Task Send(EmailLease lease)
    {
        using var scope = _scopeFactory.CreateScope();
        var services = scope.ServiceProvider;
        var db = services.GetRequiredService<VibeDbContext>();
        var job = await db.Set<EmailJob>().AsNoTracking().FirstOrDefaultAsync(x => x.Id == lease.JobId && x.LeaseToken == lease.Token);
        if (job == null)
        {
            return;
        }

        var message = await Write(services, job, lease);
        if (message == null)
        {
            return;
        }

        var transport = services.GetRequiredService<IEmailTransport>();
        var attempt = await Begin(db, lease, transport.Name);
        if (attempt == null)
        {
            _logger.LogWarning("Email {JobId} is not sent: its lease ended or it was taken over", lease.JobId);
            return;
        }

        var watch = Stopwatch.StartNew();
        EmailSendResult result;
        using (var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(_options.SendTimeoutSeconds)))
        {
            try
            {
                result = await transport.Send(message with { MessageId = $"{job.Id}.{attempt.AttemptNo}.{lease.Token:N}" }, timeout.Token);
            }
            catch (Exception ex)
            {
                // A transport tells failures in its result; for anything else nobody knows how far it got.
                _logger.LogError("Email {JobId} attempt {AttemptNo}: the mail transport failed with {Error}", job.Id, attempt.AttemptNo, ex.GetType().Name);
                result = new EmailSendResult(EmailSendOutcome.Unknown, ErrorCode: "transport-error", Detail: ex.GetType().Name);
            }
        }

        if (result.Outcome == EmailSendOutcome.NotAuthenticated)
        {
            _state.Pause(DateTimeOffset.UtcNow + PauseAfterRefusedSignIn);
        }

        await Finish(job, attempt, lease, result, (int)watch.ElapsedMilliseconds);
    }

    public async Task Recover(CancellationToken cancellationToken = default)
    {
        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VibeDbContext>();
        var jobs = db.Set<EmailJob>();

        await jobs.Where(x => (x.Status == EmailJobStatus.Pending || x.Status == EmailJobStatus.Retrying) && x.ExpiresOn <= DateTimeOffset.UtcNow)
            .ExecuteUpdateAsync(s => s
                .SetProperty(x => x.Status, EmailJobStatus.Expired)
                .SetProperty(x => x.LastErrorCode, x => x.LastErrorCode ?? "expired")
                .SetProperty(x => x.LatestUpdatedOn, DateTimeOffset.UtcNow), cancellationToken);

        // Claimed only: the mail server was not called, so it is safe to start again.
        await jobs.Where(x => x.Status == EmailJobStatus.Claimed && x.LeaseUntil < DateTimeOffset.UtcNow)
            .ExecuteUpdateAsync(s => Free(s)
                .SetProperty(x => x.Status, EmailJobStatus.Retrying)
                .SetProperty(x => x.AvailableOn, x => DateTimeOffset.UtcNow)
                .SetProperty(x => x.LatestUpdatedOn, DateTimeOffset.UtcNow), cancellationToken);

        // Sending: the worker died around the call. Only a person can find out whether it arrived.
        using (var transaction = await db.Database.BeginTransactionAsync(cancellationToken))
        {
            var lost = await db.Database.SqlQuery<long>($"""
                UPDATE t_vibecommerce_core_email_jobs
                SET "Status" = 70, "LastErrorCode" = 'worker-lost', "LeaseToken" = NULL, "LeaseUntil" = NULL, "WorkerId" = NULL, "LatestUpdatedOn" = now()
                WHERE "Status" = 40 AND "LeaseUntil" < now()
                RETURNING "Id" AS "Value"
                """).ToListAsync(cancellationToken);
            if (lost.Count > 0)
            {
                await db.Set<EmailAttempt>().Where(x => lost.Contains(x.JobId) && x.Outcome == EmailAttemptOutcome.Started)
                    .ExecuteUpdateAsync(s => s
                        .SetProperty(x => x.Outcome, EmailAttemptOutcome.Unknown)
                        .SetProperty(x => x.ErrorCode, "worker-lost")
                        .SetProperty(x => x.FinishedOn, DateTimeOffset.UtcNow), cancellationToken);
                _logger.LogWarning("The result of {Count} email(s) is unknown because their worker stopped while sending", lost.Count);
            }

            await transaction.CommitAsync(cancellationToken);
        }

        var unknown = await jobs.CountAsync(x => x.Status == EmailJobStatus.Unknown, cancellationToken);
        if (unknown > 0)
        {
            await Report(EmailProblem.UnknownResult, unknown);
        }

        var lateBefore = DateTimeOffset.UtcNow - CriticalLateAfter;
        var late = await jobs.CountAsync(x => x.Lane == EmailLane.Critical && x.CreatedOn < lateBefore
            && (x.Status == EmailJobStatus.Pending || x.Status == EmailJobStatus.Retrying), cancellationToken);
        if (late > 0)
        {
            await Report(EmailProblem.CriticalLate, late);
        }
    }

    public async Task Report(EmailProblem problem, int count = 0)
    {
        using var scope = _scopeFactory.CreateScope();
        await scope.ServiceProvider.GetRequiredService<IStaffNotifier>()
            .Notify(StaffNotificationKinds.EmailProblem, (long)problem, new { Problem = problem.ToString(), Count = count }, quietHours: 24);
    }

    /// <summary>The email to send; null when it is settled already (not needed, cannot be written) or has to wait.</summary>
    private async Task<EmailMessage> Write(IServiceProvider services, EmailJob job, EmailLease lease)
    {
        try
        {
            var template = services.GetServices<IEmailTemplate>().FirstOrDefault(x => x.Type == job.Type)
                ?? throw new InvalidOperationException("No template.");
            var content = await EmailWriter.Write(template, job);
            if (content.NotNeeded != null)
            {
                await Settle(lease, EmailJobStatus.Expired, content.NotNeeded);
                return null;
            }

            // A line break would end the header and start another one.
            var subject = content.Subject.ReplaceLineEndings(" ").Trim();
            return new EmailMessage(null, job.RecipientEmail, subject, content.Html, HtmlContent.ToTextEmail(content.Html));
        }
        catch (Exception ex) when (ex is DbException or TimeoutException || ex.GetBaseException() is DbException or TimeoutException)
        {
            // The database was away, not a fault of the email: it is free again when the lease ends.
            _logger.LogWarning("Email {JobId} could not be written now: {Error}", job.Id, ex.GetBaseException().GetType().Name);
            return null;
        }
        catch (Exception ex)
        {
            // Only the kind of error: its text may quote the data.
            _logger.LogError("Email {JobId} ({Type}) cannot be written: {Error}", job.Id, job.Type, ex.GetBaseException().GetType().Name);
            await Settle(lease, EmailJobStatus.Failed, "template-failed");
            return null;
        }
    }

    /// <summary>Ends a claimed job the mail server was never called for.</summary>
    private async Task Settle(EmailLease lease, EmailJobStatus status, string code)
    {
        using var scope = _scopeFactory.CreateScope();
        await scope.ServiceProvider.GetRequiredService<VibeDbContext>().Set<EmailJob>()
            .Where(x => x.Id == lease.JobId && x.LeaseToken == lease.Token && x.Status == EmailJobStatus.Claimed)
            .ExecuteUpdateAsync(s => Free(s)
                .SetProperty(x => x.Status, status)
                .SetProperty(x => x.LastErrorCode, code)
                .SetProperty(x => x.LatestUpdatedOn, DateTimeOffset.UtcNow));
    }

    /// <summary>Claimed → Sending with its attempt, committed before the mail server is called. Null when the job is not ours any more.</summary>
    private static async Task<EmailAttempt> Begin(VibeDbContext db, EmailLease lease, string provider)
    {
        using var transaction = await db.Database.BeginTransactionAsync();
        var begun = await db.Set<EmailJob>()
            .Where(x => x.Id == lease.JobId && x.LeaseToken == lease.Token && x.Status == EmailJobStatus.Claimed && x.LeaseUntil > DateTimeOffset.UtcNow
                && (x.ExpiresOn == null || x.ExpiresOn > DateTimeOffset.UtcNow))
            .ExecuteUpdateAsync(s => s
                .SetProperty(x => x.Status, EmailJobStatus.Sending)
                .SetProperty(x => x.AttemptCount, x => x.AttemptCount + 1)
                .SetProperty(x => x.Provider, provider)
                .SetProperty(x => x.LatestUpdatedOn, DateTimeOffset.UtcNow));
        if (begun != 1)
        {
            return null;
        }

        var job = await db.Set<EmailJob>().Where(x => x.Id == lease.JobId).Select(x => new { x.AttemptCount, x.WorkerId }).SingleAsync();
        var attempt = new EmailAttempt { JobId = lease.JobId, AttemptNo = job.AttemptCount, WorkerId = job.WorkerId, Provider = provider, StartedOn = DateTimeOffset.UtcNow };
        db.Add(attempt);
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
        return attempt;
    }

    private async Task Finish(EmailJob job, EmailAttempt attempt, EmailLease lease, EmailSendResult result, int durationMs)
    {
        for (var tries = 0; ; tries++)
        {
            try
            {
                var status = await Save(job, attempt, lease, result, durationMs);
                if (status == null)
                {
                    _logger.LogWarning("The result of email {JobId} attempt {AttemptNo} ({Outcome}) came too late and was not saved", job.Id, attempt.AttemptNo, result.Outcome);
                }
                else if (result.Outcome != EmailSendOutcome.Accepted)
                {
                    _logger.LogWarning("Email {JobId} attempt {AttemptNo} trace {TraceId}: {ErrorCode}, now {Status}", job.Id, attempt.AttemptNo, job.CorrelationId, result.ErrorCode, status);
                }

                break;
            }
            catch (Exception ex) when (tries < SaveRetries.Length)
            {
                // Only saving is repeated, never sending.
                _logger.LogWarning("The result of email {JobId} attempt {AttemptNo} could not be saved yet: {Error}", job.Id, attempt.AttemptNo, ex.GetBaseException().GetType().Name);
                await Task.Delay(SaveRetries[tries]);
            }
        }

        if (result.Outcome is EmailSendOutcome.NotAuthenticated)
        {
            await Report(EmailProblem.NotAuthenticated);
        }
        else if (result.Outcome is EmailSendOutcome.Unknown)
        {
            await Report(EmailProblem.UnknownResult, 1);
        }
    }

    /// <summary>Saves the attempt and the job together; the job's new status, or null when the job is not ours any more.</summary>
    private async Task<EmailJobStatus?> Save(EmailJob job, EmailAttempt attempt, EmailLease lease, EmailSendResult result, int durationMs)
    {
        var now = DateTimeOffset.UtcNow;
        var availableOn = job.AvailableOn;
        var (status, outcome) = result.Outcome switch
        {
            EmailSendOutcome.Accepted => (EmailJobStatus.Accepted, EmailAttemptOutcome.Accepted),
            EmailSendOutcome.Rejected => (EmailJobStatus.Failed, EmailAttemptOutcome.Rejected),
            EmailSendOutcome.Unknown => (EmailJobStatus.Unknown, EmailAttemptOutcome.Unknown),
            _ => (EmailJobStatus.Retrying, EmailAttemptOutcome.Retry)
        };
        if (status == EmailJobStatus.Retrying)
        {
            // A little later each: jobs that failed together do not all come back together.
            availableOn = now + (_options.RetryDelay(attempt.AttemptNo) * (1 + (Random.Shared.NextDouble() * 0.1)));
            status = attempt.AttemptNo >= job.MaxAttempts ? EmailJobStatus.Failed
                : job.ExpiresOn <= availableOn ? EmailJobStatus.Expired
                : EmailJobStatus.Retrying;
        }

        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VibeDbContext>();
        using var transaction = await db.Database.BeginTransactionAsync();
        var saved = await db.Set<EmailJob>()
            .Where(x => x.Id == lease.JobId && x.LeaseToken == lease.Token && x.Status == EmailJobStatus.Sending)
            .ExecuteUpdateAsync(s => Free(s)
                .SetProperty(x => x.Status, status)
                .SetProperty(x => x.AvailableOn, availableOn)
                .SetProperty(x => x.ProviderMessageId, Cut(result.MessageId, 200))
                .SetProperty(x => x.LastErrorCode, Cut(result.ErrorCode, 100))
                .SetProperty(x => x.AcceptedOn, status == EmailJobStatus.Accepted ? now : null)
                .SetProperty(x => x.LatestUpdatedOn, now));
        if (saved != 1)
        {
            return null;
        }

        await db.Set<EmailAttempt>().Where(x => x.Id == attempt.Id)
            .ExecuteUpdateAsync(s => s
                .SetProperty(x => x.Outcome, outcome)
                .SetProperty(x => x.ProviderMessageId, Cut(result.MessageId, 200))
                .SetProperty(x => x.ErrorCode, Cut(result.ErrorCode, 100))
                .SetProperty(x => x.SafeDetail, EmailPrivacy.MaskAll(result.Detail, 500))
                .SetProperty(x => x.DurationMs, durationMs)
                .SetProperty(x => x.FinishedOn, now));
        await transaction.CommitAsync();
        return status;
    }

    private static Microsoft.EntityFrameworkCore.Query.UpdateSettersBuilder<EmailJob> Free(Microsoft.EntityFrameworkCore.Query.UpdateSettersBuilder<EmailJob> setters) => setters
        .SetProperty(x => x.LeaseToken, (Guid?)null)
        .SetProperty(x => x.LeaseUntil, (DateTimeOffset?)null)
        .SetProperty(x => x.WorkerId, (string)null);

    private static string Cut(string text, int max) => text?.Length > max ? text[..max] : text;
}
