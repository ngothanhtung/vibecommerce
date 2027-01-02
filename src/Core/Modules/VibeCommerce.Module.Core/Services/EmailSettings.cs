using System.Collections.Generic;
using System.Globalization;
using Microsoft.Extensions.Configuration;

namespace VibeCommerce.Module.Core.Services;

/// <summary>Outgoing mail server (app settings "Smtp*", edited in the back office: Hệ thống > Cài đặt > Email gửi đi).</summary>
public sealed class EmailSettings
{
    public string SmtpServer { get; set; }

    public int SmtpPort { get; set; }

    /// <summary>Sign-in name of the mailbox, also the sender address of every email.</summary>
    public string SmtpUsername { get; set; }

    public string SmtpPassword { get; set; }

    /// <summary>
    /// Also send over a connection that is not encrypted or whose certificate cannot be trusted (a mail server of your own
    /// with a self-signed certificate). Anyone in between could read the password, so this is off by default.
    /// </summary>
    public bool SmtpAllowInsecure { get; set; }

    public static EmailSettings Read(IConfiguration configuration) => new()
    {
        SmtpServer = configuration.GetValue<string>(nameof(SmtpServer)),
        SmtpPort = configuration.GetValue(nameof(SmtpPort), 587),
        SmtpUsername = configuration.GetValue<string>(nameof(SmtpUsername)),
        SmtpPassword = configuration.GetValue<string>(nameof(SmtpPassword)),
        SmtpAllowInsecure = configuration.GetValue(nameof(SmtpAllowInsecure), false)
    };

    public IReadOnlyDictionary<string, string> ToAppSettings() => new Dictionary<string, string>
    {
        [nameof(SmtpServer)] = SmtpServer,
        [nameof(SmtpPort)] = SmtpPort.ToString(CultureInfo.InvariantCulture),
        [nameof(SmtpUsername)] = SmtpUsername,
        [nameof(SmtpPassword)] = SmtpPassword,
        [nameof(SmtpAllowInsecure)] = SmtpAllowInsecure ? "true" : "false"
    };
}
