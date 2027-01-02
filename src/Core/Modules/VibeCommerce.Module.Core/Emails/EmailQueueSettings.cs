using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.Globalization;
using System.Linq;
using Microsoft.Extensions.Configuration;

namespace VibeCommerce.Module.Core.Emails;

/// <summary>How the store sends email (app settings "Emails.*", edited with the outgoing mail server); every host follows a change at once.</summary>
public sealed class EmailQueueSettings
{
    public const string Prefix = "Emails.";

    public const int DefaultMaxPerMinute = 60;

    /// <summary>Off = emails wait in the queue.</summary>
    public bool WorkerEnabled { get; set; } = true;

    /// <summary>Which of <see cref="EmailTypes.Movable"/> go through the queue.</summary>
    public IReadOnlySet<string> QueuedTypes { get; set; } = new HashSet<string>();

    /// <summary>Which of <see cref="EmailTypes.Optional"/> are sent.</summary>
    public IReadOnlySet<string> EnabledTypes { get; set; } = new HashSet<string>();

    /// <summary>Emails per minute, all lanes; a fifth is kept for the critical one.</summary>
    public int MaxPerMinute { get; set; } = DefaultMaxPerMinute;

    /// <summary>After this many days a finished job forgets its address and content.</summary>
    public int PayloadRetentionDays { get; set; } = 30;

    /// <summary>After this many days a finished job is deleted.</summary>
    public int RetentionDays { get; set; } = 180;

    public bool IsEnabled(string type) => !EmailTypes.Optional.ContainsKey(type) || EnabledTypes.Contains(type);

    public bool IsQueued(string type) => !EmailTypes.Movable.Contains(type) || QueuedTypes.Contains(type);

    public static EmailQueueSettings Read(IConfiguration configuration) => new()
    {
        WorkerEnabled = configuration.GetValue(Prefix + nameof(WorkerEnabled), true),
        QueuedTypes = (configuration[Prefix + nameof(QueuedTypes)] ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).ToHashSet(),
        EnabledTypes = EmailTypes.Optional.Where(x => configuration.GetValue(EnabledKey(x.Key), x.Value)).Select(x => x.Key).ToHashSet(),
        MaxPerMinute = Math.Clamp(configuration.GetValue(Prefix + nameof(MaxPerMinute), DefaultMaxPerMinute), 1, 10_000),
        PayloadRetentionDays = Math.Clamp(configuration.GetValue(Prefix + nameof(PayloadRetentionDays), 30), 1, 3650),
        RetentionDays = Math.Clamp(configuration.GetValue(Prefix + nameof(RetentionDays), 180), 1, 3650)
    };

    public IReadOnlyDictionary<string, string> ToAppSettings()
    {
        var values = new Dictionary<string, string>
        {
            [Prefix + nameof(WorkerEnabled)] = WorkerEnabled ? "true" : "false",
            [Prefix + nameof(QueuedTypes)] = string.Join(',', EmailTypes.Movable.Where(QueuedTypes.Contains)),
            [Prefix + nameof(MaxPerMinute)] = MaxPerMinute.ToString(CultureInfo.InvariantCulture)
        };
        foreach (var type in EmailTypes.Optional.Keys)
        {
            values[EnabledKey(type)] = EnabledTypes.Contains(type) ? "true" : "false";
        }

        return values;
    }

    private static string EnabledKey(string type) => $"{Prefix}Enabled.{type}";
}

/// <summary>Technical settings of the sending worker (section "EmailQueue" of the back office host's appsettings), checked at startup.</summary>
public sealed class EmailWorkerOptions : IValidatableObject
{
    public const string Section = "EmailQueue";

    [Range(1, 20)]
    public int CriticalConcurrency { get; set; } = 2;

    [Range(1, 50)]
    public int TransactionalConcurrency { get; set; } = 3;

    [Range(50, 60_000)]
    public int CriticalPollMs { get; set; } = 500;

    [Range(50, 60_000)]
    public int IdlePollMs { get; set; } = 2000;

    [Range(10, 3600)]
    public int LeaseSeconds { get; set; } = 120;

    [Range(1, 600)]
    public int SendTimeoutSeconds { get; set; } = 30;

    [Range(1, 3600)]
    public int RecoverySeconds { get; set; } = 30;

    [Range(1, 20)]
    public int MaxAttempts { get; set; } = 6;

    /// <summary>Wait after the 1st, 2nd… failed attempt; the last one repeats. Empty = 10 s, 30 s, 2 min, 10 min, 30 min.</summary>
    public int[] RetryDelaysSeconds { get; set; } = [];

    private static readonly int[] DefaultRetryDelays = [10, 30, 120, 600, 1800];

    public TimeSpan RetryDelay(int attempts)
    {
        var delays = RetryDelaysSeconds is { Length: > 0 } ? RetryDelaysSeconds : DefaultRetryDelays;
        return TimeSpan.FromSeconds(delays[Math.Clamp(attempts - 1, 0, delays.Length - 1)]);
    }

    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        // Otherwise another worker would call an email lost while this one is still sending it.
        if (LeaseSeconds < SendTimeoutSeconds * 2)
        {
            yield return new ValidationResult($"{Section}:{nameof(LeaseSeconds)} must be at least twice {nameof(SendTimeoutSeconds)}.");
        }

        if (RetryDelaysSeconds?.Any(x => x < 0) == true)
        {
            yield return new ValidationResult($"{Section}:{nameof(RetryDelaysSeconds)} cannot be negative.");
        }
    }
}
