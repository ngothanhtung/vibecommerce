using System.Threading;
using System.Threading.Tasks;

namespace VibeCommerce.Module.Core.Emails;

public sealed record EmailMessage(string MessageId, string To, string Subject, string Html, string Text);

public enum EmailSendOutcome
{
    /// <summary>The mail server took it.</summary>
    Accepted,

    /// <summary>It did not take it, and may take it later.</summary>
    Retry,

    /// <summary>It will never take it.</summary>
    Rejected,

    /// <summary>The connection was lost while the content was on its way: it may have taken it.</summary>
    Unknown,

    /// <summary>It does not know our account: every email fails until the settings are right.</summary>
    NotAuthenticated
}

/// <param name="Detail">The server's answer; may hold addresses, so it is masked before it is stored or logged.</param>
public sealed record EmailSendResult(EmailSendOutcome Outcome, string MessageId = null, string ErrorCode = null, string Detail = null);

/// <summary>Hands one email to a mail service and tells what became of it. Never throws for what the service does.</summary>
public interface IEmailTransport
{
    string Name { get; }

    /// <summary>Whether the store set it up; sending waits until it did.</summary>
    bool IsConfigured { get; }

    Task<EmailSendResult> Send(EmailMessage message, CancellationToken cancellationToken);
}
