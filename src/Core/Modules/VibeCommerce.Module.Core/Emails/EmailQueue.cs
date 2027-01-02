using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.Linq;
using System.Net.Mail;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using VibeCommerce.Infrastructure;
using VibeCommerce.Infrastructure.Json;
using VibeCommerce.Infrastructure.Modules;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Core.Extensions;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Core.Services;

namespace VibeCommerce.Module.Core.Emails;

/// <summary>An email to write into the queue.</summary>
public sealed class EmailRequest
{
    /// <summary>What happened and to whom; the same key is the same email.</summary>
    public string Key { get; set; }

    public string Type { get; set; }

    public string RecipientEmail { get; set; }

    /// <summary>The account it goes to; also decides the language when <see cref="Locale"/> is null.</summary>
    public long? RecipientUserId { get; set; }

    /// <summary>Language to write in; null = the shopper's when they are the one doing this, else the account's, else the store's.</summary>
    public string Locale { get; set; }

    public string BusinessType { get; set; }

    public long? BusinessId { get; set; }

    /// <summary>What the template needs, as it is now. Never a secret.</summary>
    public object Data { get; set; }

    /// <summary>Useless after this long.</summary>
    public TimeSpan? ExpiresAfter { get; set; }

    /// <summary>
    /// Somebody asked for this and may ask several times: an email of the same kind and content that still waits is enough.
    /// Needs <see cref="RecipientUserId"/>.
    /// </summary>
    public bool ReuseWaiting { get; set; }
}

/// <summary>What became of <see cref="IEmailQueue.Send"/>: queued (its job), sent at once, or neither.</summary>
public sealed record EmailDelivery(bool Success, long? JobId = null);

/// <summary>The same key was used for an email to somebody else or with other content.</summary>
public class EmailIdempotencyConflictException(string key) : InvalidOperationException($"email-idempotency-conflict: {key}");

/// <summary>Where every host writes its emails; the back office host sends them (<see cref="EmailDispatcher"/>).</summary>
public interface IEmailQueue
{
    /// <summary>Whether the store sends this kind of email at all.</summary>
    bool IsEnabled(string type);

    /// <summary>Whether this kind goes through the queue yet (else its old, direct way is used).</summary>
    bool IsQueued(string type);

    /// <summary>
    /// Writes the email in the caller's transaction (there must be one): both are saved or neither. Null when nobody can get it
    /// (no address, a guest's or the cash register's stand-in address) or the store turned this kind off.
    /// </summary>
    Task<EmailJob> Enqueue(EmailRequest request);

    /// <summary>
    /// For the emails of <see cref="EmailTypes.Movable"/>: queues it (in the caller's transaction, else in one of its own)
    /// once its type moved to the queue; until then it is written and sent here and now, and a failure is only logged.
    /// </summary>
    Task<EmailDelivery> Send(EmailRequest request);

    /// <summary>The same email once more as a job of its own, in the caller's transaction. Staff asked for it, so the switch of its type does not count.</summary>
    Task<EmailJob> Copy(EmailJob job, string key);
}

public static class EmailQueueExtensions
{
    /// <summary>
    /// Commits a change together with its email. One that is still sent directly goes out after the commit: a slow mail
    /// server must not hold locks, and nobody should read about a change that was not saved.
    /// </summary>
    public static async Task CommitWith(this IEmailQueue queue, IDbContextTransaction transaction, string type, Func<Task> send)
    {
        var queued = queue.IsQueued(type);
        if (queued)
        {
            await send();
        }

        await transaction.CommitAsync();
        if (!queued)
        {
            await send();
        }
    }
}

public class EmailQueue(VibeDbContext db, IEnumerable<IEmailTemplate> templates, IConfiguration configuration,
    IWorkContext workContext, IEmailSender sender, IOptions<EmailWorkerOptions> options, ILogger<EmailQueue> logger) : IEmailQueue
{
    private static readonly string[] StandInDomains = [WalkInCustomer.NoEmailDomain, WorkContext.GuestEmailDomain];

    private readonly VibeDbContext _db = db;
    private readonly IEnumerable<IEmailTemplate> _templates = templates;
    private readonly IConfiguration _configuration = configuration;
    private readonly IWorkContext _workContext = workContext;
    private readonly IEmailSender _sender = sender;
    private readonly EmailWorkerOptions _options = options.Value;
    private readonly ILogger _logger = logger;

    public bool IsEnabled(string type) => EmailQueueSettings.Read(_configuration).IsEnabled(type);

    public bool IsQueued(string type) => EmailQueueSettings.Read(_configuration).IsQueued(type);

    public async Task<EmailJob> Enqueue(EmailRequest request)
    {
        if (_db.Database.CurrentTransaction == null)
        {
            throw new InvalidOperationException($"An email ({request.Type}) can only be queued inside a transaction: it must be saved together with what it is about.");
        }

        var template = Template(request.Type);
        var email = request.RecipientEmail?.Trim();
        if (!CanReceive(email) || !IsEnabled(request.Type))
        {
            return null;
        }

        var payload = VibeJson.Serialize(request.Data);
        if (request.ReuseWaiting && await Waiting(request, email, payload) is { } waiting)
        {
            return waiting;
        }

        var now = DateTimeOffset.UtcNow;
        var job = new EmailJob
        {
            IdempotencyKey = request.Key,
            Type = request.Type,
            TemplateVersion = template.Version,
            BusinessType = request.BusinessType,
            BusinessId = request.BusinessId,
            Lane = template.Lane,
            RecipientUserId = request.RecipientUserId,
            RecipientEmail = email,
            Locale = await Locale(request),
            Payload = payload,
            MaxAttempts = _options.MaxAttempts,
            ExpiresOn = now + request.ExpiresAfter,
            CorrelationId = Activity.Current?.TraceId.ToString(),
            CreatedOn = now,
            LatestUpdatedOn = now
        };
        if (await Insert(_db, job))
        {
            return job;
        }

        var existing = await _db.Set<EmailJob>().AsNoTracking().SingleAsync(x => x.IdempotencyKey == request.Key);
        return Same(existing, job) ? existing : throw new EmailIdempotencyConflictException(request.Key);
    }

    public async Task<EmailDelivery> Send(EmailRequest request)
    {
        if (!IsQueued(request.Type))
        {
            return new EmailDelivery(await SendNow(request));
        }

        using var transaction = _db.Database.CurrentTransaction == null ? await _db.Database.BeginTransactionAsync() : null;
        var job = await Enqueue(request);
        if (transaction != null)
        {
            await transaction.CommitAsync();
        }

        return new EmailDelivery(job != null, job?.Id);
    }

    public async Task<EmailJob> Copy(EmailJob job, string key)
    {
        var now = DateTimeOffset.UtcNow;
        var copy = new EmailJob
        {
            IdempotencyKey = key,
            ParentId = job.Id,
            Type = job.Type,
            TemplateVersion = job.TemplateVersion,
            BusinessType = job.BusinessType,
            BusinessId = job.BusinessId,
            Lane = job.Lane,
            Priority = job.Priority,
            RecipientUserId = job.RecipientUserId,
            RecipientEmail = job.RecipientEmail,
            Locale = job.Locale,
            Payload = job.Payload,
            MaxAttempts = _options.MaxAttempts,
            CorrelationId = Activity.Current?.TraceId.ToString(),
            CreatedOn = now,
            LatestUpdatedOn = now
        };
        return await Insert(_db, copy) ? copy : throw new EmailIdempotencyConflictException(key);
    }

    private async Task<bool> SendNow(EmailRequest request)
    {
        var template = Template(request.Type);
        var email = request.RecipientEmail?.Trim();
        if (!CanReceive(email))
        {
            return false;
        }

        try
        {
            var content = await EmailWriter.Write(template, new EmailJob
            {
                Type = request.Type,
                RecipientEmail = email,
                RecipientUserId = request.RecipientUserId,
                BusinessType = request.BusinessType,
                BusinessId = request.BusinessId,
                Locale = await Locale(request),
                Payload = VibeJson.Serialize(request.Data)
            });
            if (content.NotNeeded != null)
            {
                return false;
            }

            await _sender.SendEmailAsync(email, content.Subject, content.Html, true);
            return true;
        }
        catch (Exception ex)
        {
            // The mail server's text may quote the address.
            _logger.LogWarning("The {Type} email about {BusinessType} {BusinessId} could not be sent: {Error} {Detail}",
                request.Type, request.BusinessType, request.BusinessId, ex.GetType().Name, EmailPrivacy.MaskAll(ex.Message));
            return false;
        }
    }

    private IEmailTemplate Template(string type) => _templates.FirstOrDefault(x => x.Type == type) ?? throw new ArgumentException($"Unknown email type {type}.", nameof(type));

    /// <summary>
    /// Saves the job at once; false when its key is taken. "ON CONFLICT DO NOTHING" instead of catching the error, which would
    /// spoil the caller's transaction; any other violated constraint still throws. Other changes of the context stay unsaved.
    /// It is due by the database's clock, the one workers claim with: a host's clock may be a little ahead.
    /// </summary>
    internal static async Task<bool> Insert(VibeDbContext db, EmailJob job)
    {
        var ids = await db.Database.SqlQuery<long>($"""
            INSERT INTO t_vibecommerce_core_email_jobs
                ("IdempotencyKey", "ParentId", "Type", "TemplateVersion", "BusinessType", "BusinessId", "Lane", "Priority",
                 "RecipientUserId", "RecipientEmail", "Locale", "Payload", "Status", "AttemptCount", "MaxAttempts",
                 "AvailableOn", "ExpiresOn", "CorrelationId", "CreatedOn", "LatestUpdatedOn")
            VALUES
                ({job.IdempotencyKey}, {job.ParentId}, {job.Type}, {job.TemplateVersion}, {job.BusinessType}, {job.BusinessId}, {(int)job.Lane}, {job.Priority},
                 {job.RecipientUserId}, {job.RecipientEmail}, {job.Locale}, {job.Payload}, {(int)job.Status}, 0, {job.MaxAttempts},
                 now(), {job.ExpiresOn}, {job.CorrelationId}, {job.CreatedOn}, {job.LatestUpdatedOn})
            ON CONFLICT ("IdempotencyKey") DO NOTHING
            RETURNING "Id" AS "Value"
            """).ToListAsync();
        if (ids.Count == 0)
        {
            return false;
        }

        job.SavedAs(ids[0]);
        return true;
    }

    public static bool CanReceive(string email) =>
        !string.IsNullOrEmpty(email) && email.Length <= 256 && !email.Any(char.IsControl)
        && !StandInDomains.Any(x => email.EndsWith(x, StringComparison.OrdinalIgnoreCase))
        && MailAddress.TryCreate(email, out var address) && address.Address == email;

    private static bool Same(EmailJob a, EmailJob b) =>
        // An old job forgets its address and content: then the key alone tells.
        a.Type == b.Type && (a.Payload == null
            || (a.Payload == b.Payload && string.Equals(a.RecipientEmail, b.RecipientEmail, StringComparison.OrdinalIgnoreCase)));

    private async Task<EmailJob> Waiting(EmailRequest request, string email, string payload)
    {
        // One request of this person after the other: of two clicks at once, the second finds the first one's job.
        await _db.Database.ExecuteSqlAsync($"""SELECT 1 FROM t_vibecommerce_core_users WHERE "Id" = {request.RecipientUserId} FOR UPDATE""");
        return await _db.Set<EmailJob>().AsNoTracking()
            .Where(x => x.Type == request.Type && x.RecipientUserId == request.RecipientUserId && x.RecipientEmail == email && x.Payload == payload
                && (x.Status == EmailJobStatus.Pending || x.Status == EmailJobStatus.Retrying)
                && (x.ExpiresOn == null || x.ExpiresOn > DateTimeOffset.UtcNow))
            .OrderByDescending(x => x.Id)
            .FirstOrDefaultAsync();
    }

    private async Task<string> Locale(EmailRequest request)
    {
        if (!string.IsNullOrEmpty(request.Locale))
        {
            return request.Locale;
        }

        if (request.RecipientUserId is { } userId)
        {
            // Staff working in their language must not decide the customer's.
            if (GlobalConfiguration.HostKind is ModuleKind.FrontStoreWeb or ModuleKind.FrontStoreApi
                && (await _workContext.FindCurrentUser())?.Id == userId)
            {
                return CultureInfo.CurrentUICulture.Name;
            }

            var culture = await _db.Set<User>().Where(x => x.Id == userId).Select(x => x.Culture).FirstOrDefaultAsync();
            if (!string.IsNullOrEmpty(culture) && GlobalConfiguration.Cultures.Any(x => x.Id == culture))
            {
                return culture;
            }
        }

        return GlobalConfiguration.DefaultCulture;
    }
}
