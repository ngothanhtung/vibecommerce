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

    public static EmailSettings Read(IConfiguration configuration) => new()
    {
        SmtpServer = configuration.GetValue<string>(nameof(SmtpServer)),
        SmtpPort = configuration.GetValue(nameof(SmtpPort), 587),
        SmtpUsername = configuration.GetValue<string>(nameof(SmtpUsername)),
        SmtpPassword = configuration.GetValue<string>(nameof(SmtpPassword))
    };

    public IReadOnlyDictionary<string, string> ToAppSettings() => new Dictionary<string, string>
    {
        [nameof(SmtpServer)] = SmtpServer,
        [nameof(SmtpPort)] = SmtpPort.ToString(CultureInfo.InvariantCulture),
        [nameof(SmtpUsername)] = SmtpUsername,
        [nameof(SmtpPassword)] = SmtpPassword
    };
}
