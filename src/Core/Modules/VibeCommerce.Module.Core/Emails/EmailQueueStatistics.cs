using System;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Core.Models;

namespace VibeCommerce.Module.Core.Emails;

/// <summary>Counts of the queue, and its cleanup.</summary>
public class EmailQueueStatistics(VibeDbContext db, IConfiguration configuration)
{
    private readonly VibeDbContext _db = db;
    private readonly IConfiguration _configuration = configuration;

    private IQueryable<EmailJob> Waiting => _db.Set<EmailJob>().Where(x => x.Status == EmailJobStatus.Pending || x.Status == EmailJobStatus.Retrying);

    public Task<int> Queued(CancellationToken cancellationToken = default) => Waiting.CountAsync(cancellationToken);

    /// <summary>Emails that could be sent right now.</summary>
    public Task<int> Due(CancellationToken cancellationToken = default) => Waiting.CountAsync(x => x.AvailableOn <= DateTimeOffset.UtcNow, cancellationToken);

    /// <summary>Since when the email waiting longest could have been sent.</summary>
    public Task<DateTimeOffset?> OldestDue(CancellationToken cancellationToken = default) =>
        Waiting.Where(x => x.AvailableOn <= DateTimeOffset.UtcNow).MinAsync(x => (DateTimeOffset?)x.AvailableOn, cancellationToken);

    public Task<int> Unknown(CancellationToken cancellationToken = default) =>
        _db.Set<EmailJob>().CountAsync(x => x.Status == EmailJobStatus.Unknown, cancellationToken);

    /// <summary>Finished jobs lose their address and content after a while, and are deleted later. Waiting ones and unknown results stay whole.</summary>
    public async Task Clean(CancellationToken cancellationToken = default)
    {
        var settings = EmailQueueSettings.Read(_configuration);
        EmailJobStatus[] finished = [EmailJobStatus.Accepted, EmailJobStatus.Failed, EmailJobStatus.Expired, EmailJobStatus.Canceled];
        var deleteBefore = DateTimeOffset.UtcNow.AddDays(-settings.RetentionDays);
        await _db.Set<EmailJob>().Where(x => finished.Contains(x.Status) && x.LatestUpdatedOn < deleteBefore).ExecuteDeleteAsync(cancellationToken);
        var forgetBefore = DateTimeOffset.UtcNow.AddDays(-settings.PayloadRetentionDays);
        await _db.Set<EmailJob>()
            .Where(x => finished.Contains(x.Status) && x.LatestUpdatedOn < forgetBefore && (x.Payload != null || x.RecipientEmail != null))
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.Payload, (string)null).SetProperty(x => x.RecipientEmail, (string)null), cancellationToken);
    }
}
