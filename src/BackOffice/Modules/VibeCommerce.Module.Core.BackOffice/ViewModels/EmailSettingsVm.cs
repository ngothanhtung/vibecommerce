using System.Collections.Generic;

namespace VibeCommerce.Module.Core.BackOffice.ViewModels;

/// <param name="SmtpFromAddress">Sender address; empty = the user name.</param>
/// <param name="SmtpFromName">Sender name; empty = the address.</param>
/// <param name="SmtpReplyTo">Where answers go; empty = the sender address.</param>
/// <param name="IsComplete">The saved settings are enough to send.</param>
public record EmailSettingsVm(string SmtpServer, int SmtpPort, string SmtpUsername, bool HasPassword, bool SmtpAllowInsecure,
    string SmtpFromAddress, string SmtpFromName, string SmtpReplyTo, bool IsComplete);

public class EmailSettingsForm
{
    public string SmtpServer { get; set; }

    public int SmtpPort { get; set; }

    /// <summary>Empty = the server asks for no sign-in.</summary>
    public string SmtpUsername { get; set; }

    /// <summary>Empty = keep the saved password.</summary>
    public string SmtpPassword { get; set; }

    /// <summary>Also send without TLS or to a server whose certificate cannot be trusted.</summary>
    public bool SmtpAllowInsecure { get; set; }

    /// <summary>Needed when the user name is not an email address.</summary>
    public string SmtpFromAddress { get; set; }

    public string SmtpFromName { get; set; }

    public string SmtpReplyTo { get; set; }
}

public class EmailTestForm
{
    public string Email { get; set; }
}

/// <summary>How the store sends: which emails customers get, how fast, and which go through the queue.</summary>
public class EmailSendingForm
{
    /// <summary>Off = emails are written and wait.</summary>
    public bool WorkerEnabled { get; set; }

    public int MaxPerMinute { get; set; }

    /// <summary>The emails to customers that are on, of <see cref="EmailSendingVm.OptionalTypes"/>.</summary>
    public IList<string> EnabledTypes { get; set; } = [];

    /// <summary>The emails that moved to the queue, of <see cref="EmailSendingVm.MovableTypes"/>.</summary>
    public IList<string> QueuedTypes { get; set; } = [];
}

/// <param name="OptionalTypes">Emails to customers that can be turned off.</param>
/// <param name="MovableTypes">Emails that were sent directly before the queue existed.</param>
public record EmailSendingVm(bool WorkerEnabled, int MaxPerMinute, IList<string> EnabledTypes, IList<string> QueuedTypes, IList<string> OptionalTypes, IList<string> MovableTypes);
