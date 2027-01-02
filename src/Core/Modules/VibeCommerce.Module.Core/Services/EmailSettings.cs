using System.Collections.Generic;
using System.Globalization;
using Microsoft.Extensions.Configuration;

namespace VibeCommerce.Module.Core.Services;

/// <summary>Outgoing mail server (app settings "Smtp*", edited in the back office: System > Outgoing email).</summary>
public sealed class EmailSettings
{
    public string SmtpServer { get; set; }

    public int SmtpPort { get; set; }

    /// <summary>Sign-in name of the mailbox; empty = the server asks for none. Also the sender address while <see cref="SmtpFromAddress"/> is empty.</summary>
    public string SmtpUsername { get; set; }

    public string SmtpPassword { get; set; }

    /// <summary>
    /// Also send over a connection that is not encrypted or whose certificate cannot be trusted (a mail server of your own
    /// with a self-signed certificate). Anyone in between could read the password, so this is off by default.
    /// </summary>
    public bool SmtpAllowInsecure { get; set; }

    /// <summary>Sender address when it is not the sign-in name.</summary>
    public string SmtpFromAddress { get; set; }

    /// <summary>Sender name; empty = the address.</summary>
    public string SmtpFromName { get; set; }

    /// <summary>Where answers go; empty = to the sender address.</summary>
    public string SmtpReplyTo { get; set; }

    public string FromAddress => string.IsNullOrWhiteSpace(SmtpFromAddress) ? SmtpUsername : SmtpFromAddress;

    public string FromName => string.IsNullOrWhiteSpace(SmtpFromName) ? FromAddress : SmtpFromName;

    /// <summary>Enough to send: a server, a sender, and the password when there is a name to sign in with.</summary>
    public bool IsComplete => !string.IsNullOrWhiteSpace(SmtpServer) && !string.IsNullOrWhiteSpace(FromAddress)
        && (string.IsNullOrEmpty(SmtpUsername) || !string.IsNullOrEmpty(SmtpPassword));

    public static EmailSettings Read(IConfiguration configuration) => new()
    {
        SmtpServer = configuration.GetValue<string>(nameof(SmtpServer)),
        SmtpPort = configuration.GetValue(nameof(SmtpPort), 587),
        SmtpUsername = configuration.GetValue<string>(nameof(SmtpUsername)),
        SmtpPassword = configuration.GetValue<string>(nameof(SmtpPassword)),
        SmtpAllowInsecure = configuration.GetValue(nameof(SmtpAllowInsecure), false),
        SmtpFromAddress = configuration.GetValue<string>(nameof(SmtpFromAddress)),
        SmtpFromName = configuration.GetValue<string>(nameof(SmtpFromName)),
        SmtpReplyTo = configuration.GetValue<string>(nameof(SmtpReplyTo))
    };

    public IReadOnlyDictionary<string, string> ToAppSettings() => new Dictionary<string, string>
    {
        [nameof(SmtpServer)] = SmtpServer,
        [nameof(SmtpPort)] = SmtpPort.ToString(CultureInfo.InvariantCulture),
        [nameof(SmtpUsername)] = SmtpUsername,
        [nameof(SmtpPassword)] = SmtpPassword,
        [nameof(SmtpAllowInsecure)] = SmtpAllowInsecure ? "true" : "false",
        [nameof(SmtpFromAddress)] = SmtpFromAddress,
        [nameof(SmtpFromName)] = SmtpFromName,
        [nameof(SmtpReplyTo)] = SmtpReplyTo
    };
}
