using System.Threading;
using System.Threading.Tasks;
using VibeCommerce.Infrastructure.Json;
using VibeCommerce.Module.Core.Models;

namespace VibeCommerce.Module.Core.Emails;

/// <summary>What the recipient reads. The plain text part is made from the HTML.</summary>
public sealed record EmailContent(string Subject, string Html)
{
    /// <summary>Why the email is not needed any more (the account was closed, the invitation was used…): it expires unsent.</summary>
    public string NotNeeded { get; private init; }

    public static EmailContent Skip(string code) => new(null, null) { NotNeeded = code };
}

/// <summary>
/// One kind of email, registered by the module it belongs to. It must live in a Core module: the back office host, which sends
/// the emails of every host, loads no storefront modules.
/// </summary>
public interface IEmailTemplate
{
    /// <summary>One of <see cref="EmailTypes"/>.</summary>
    string Type { get; }

    /// <summary>Raised when the data changes shape; jobs of the version before must still be readable until they are sent.</summary>
    int Version { get; }

    EmailLane Lane { get; }

    /// <summary>Writes the email in the current UI culture (the job's language).</summary>
    Task<EmailContent> Render(EmailJob job, CancellationToken cancellationToken);
}

/// <summary>Template whose payload is <typeparamref name="TData"/>.</summary>
public abstract class EmailTemplate<TData> : IEmailTemplate where TData : class
{
    public abstract string Type { get; }

    public virtual int Version => 1;

    public virtual EmailLane Lane => EmailLane.Transactional;

    public Task<EmailContent> Render(EmailJob job, CancellationToken cancellationToken) =>
        Render(job, VibeJson.Deserialize<TData>(job.Payload), cancellationToken);

    protected abstract Task<EmailContent> Render(EmailJob job, TData data, CancellationToken cancellationToken);
}
