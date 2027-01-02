using System;
using System.Collections.Generic;
using VibeCommerce.Module.Core.Models;

namespace VibeCommerce.Module.Core.Emails;

/// <summary>
/// What the sending worker of this process is doing: its pause after a refused sign-in and its share of emails per minute
/// (several back office processes each have their own).
/// </summary>
public class EmailWorkerState
{
    private static readonly TimeSpan Window = TimeSpan.FromMinutes(1);

    private readonly object _lock = new();
    private readonly Queue<DateTimeOffset> _taken = new();

    /// <summary>Host and process, written on what it claims.</summary>
    public string WorkerId { get; } = $"{Environment.MachineName}:{Environment.ProcessId}:{Guid.NewGuid().ToString("N")[..6]}";

    /// <summary>When it last looked for emails; null = not since the process started.</summary>
    public DateTimeOffset? LastRunOn { get; set; }

    public DateTimeOffset? PausedUntil { get; private set; }

    public bool IsPaused(DateTimeOffset now) => PausedUntil > now;

    public void Pause(DateTimeOffset until) => PausedUntil = until;

    /// <summary>
    /// Takes up to <paramref name="wanted"/> sends from the last minute's allowance. A fifth of it is only for the critical
    /// lane, so a pile of other emails never makes a password reset wait.
    /// </summary>
    public int Take(EmailLane lane, int wanted, int maxPerMinute, DateTimeOffset now)
    {
        lock (_lock)
        {
            while (_taken.TryPeek(out var oldest) && oldest <= now - Window)
            {
                _taken.Dequeue();
            }

            var limit = lane == EmailLane.Critical ? maxPerMinute : maxPerMinute - (maxPerMinute / 5);
            var granted = Math.Clamp(limit - _taken.Count, 0, wanted);
            for (var i = 0; i < granted; i++)
            {
                _taken.Enqueue(now);
            }

            return granted;
        }
    }

    /// <summary>Gives back what was taken and not used.</summary>
    public void Return(int count)
    {
        lock (_lock)
        {
            var kept = _taken.ToArray()[..Math.Max(_taken.Count - count, 0)];
            _taken.Clear();
            foreach (var time in kept)
            {
                _taken.Enqueue(time);
            }
        }
    }
}
