using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Npgsql;
using Microsoft.AspNetCore.Identity;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Infrastructure.Localization;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.Models;

namespace VibeCommerce.Hosting;

/// <summary>
/// BackOfficeApi and FrontStoreWeb are separate processes with their own in-memory state
/// (configuration loaded from t_vibecommerce_core_app_settings, cached UI strings and content translations).
/// When a save touches that data, <see cref="ChangeNotificationInterceptor"/> sends a PostgreSQL
/// NOTIFY and <see cref="ChangeNotificationListener"/> in every host reloads what is affected.
/// </summary>
public static class ChangeTopics
{
    public const string Channel = "vibe_changes";
    public const string Settings = "settings";
    public const string Localization = "localization";
    public const string Permissions = "permissions";

    internal static string For(Type entityType)
    {
        if (entityType == typeof(AppSetting))
        {
            return Settings;
        }

        if (entityType == typeof(Resource) || entityType == typeof(Culture) || entityType == typeof(LocalizedContentProperty))
        {
            return Localization;
        }

        if (entityType == typeof(IdentityRoleClaim<long>) || entityType == typeof(Role))
        {
            return Permissions;
        }

        return null;
    }
}

/// <summary>
/// The <see cref="StorefrontTagAttribute"/>s of the entities a save touches, sent on <see cref="StorefrontChanges.Channel"/>:
/// FrontStoreApi passes them to the headless storefront, which then renders the pages showing that data again.
/// </summary>
internal static class StorefrontTags
{
    /// <summary>A NOTIFY payload holds less than 8,000 bytes.</summary>
    private const int MaxPayloadLength = 7000;

    private static readonly ConcurrentDictionary<Type, StorefrontTagAttribute[]> Attributes = new();

    public static IEnumerable<string> For(EntityEntry entry)
    {
        foreach (var attribute in Attributes.GetOrAdd(entry.Metadata.ClrType, type => [.. type.GetCustomAttributes<StorefrontTagAttribute>()]))
        {
            if (attribute.SkipAdded && entry.State == EntityState.Added)
            {
                continue;
            }

            if (attribute.Except.Length > 0 && entry.State == EntityState.Modified
                && entry.Properties.Where(p => p.IsModified).All(p => attribute.Except.Contains(p.Metadata.Name)))
            {
                continue;
            }

            if (attribute.Key == null)
            {
                yield return attribute.Tag;
                continue;
            }

            // A record that has no id yet is on no page.
            var key = entry.Property(attribute.Key);
            if (!key.IsTemporary && key.CurrentValue is long and > 0)
            {
                yield return $"{attribute.Tag}:{key.CurrentValue}";
            }
        }
    }

    public static IEnumerable<string> Payloads(IReadOnlyCollection<string> tags)
    {
        if (tags.Contains(StorefrontChanges.All))
        {
            return [StorefrontChanges.All];
        }

        var payloads = new List<string>();
        foreach (var tag in tags)
        {
            if (payloads.Count > 0 && payloads[^1].Length + tag.Length < MaxPayloadLength)
            {
                payloads[^1] += "," + tag;
            }
            else
            {
                payloads.Add(tag);
            }
        }

        return payloads;
    }
}

public sealed class ChangeNotificationInterceptor : SaveChangesInterceptor
{
    private readonly ConditionalWeakTable<DbContext, List<Notification>> _pending = [];

    private sealed record Notification(string Channel, string Payload);

    public override InterceptionResult<int> SavingChanges(DbContextEventData eventData, InterceptionResult<int> result)
    {
        Capture(eventData.Context);
        return result;
    }

    public override ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
    {
        Capture(eventData.Context);
        return ValueTask.FromResult(result);
    }

    public override int SavedChanges(SaveChangesCompletedEventData eventData, int result)
    {
        foreach (var (channel, payload) in Take(eventData.Context))
        {
            eventData.Context.Database.ExecuteSqlRaw("SELECT pg_notify({0}, {1})", channel, payload);
        }

        return result;
    }

    public override async ValueTask<int> SavedChangesAsync(SaveChangesCompletedEventData eventData, int result, CancellationToken cancellationToken = default)
    {
        foreach (var (channel, payload) in Take(eventData.Context))
        {
            await eventData.Context.Database.ExecuteSqlRawAsync("SELECT pg_notify({0}, {1})", [channel, payload], cancellationToken);
        }

        return result;
    }

    public override void SaveChangesFailed(DbContextErrorEventData eventData) => Take(eventData.Context);

    private void Capture(DbContext context)
    {
        if (context == null || !context.Database.IsNpgsql())
        {
            return;
        }

        var entries = context.ChangeTracker.Entries()
            .Where(e => e.State is EntityState.Added or EntityState.Modified or EntityState.Deleted)
            .ToList();
        List<Notification> notifications =
        [
            .. entries.Select(e => ChangeTopics.For(e.Metadata.ClrType)).Where(t => t != null).Distinct().Select(t => new Notification(ChangeTopics.Channel, t)),
            .. StorefrontTags.Payloads([.. entries.SelectMany(StorefrontTags.For).Distinct()]).Select(p => new Notification(StorefrontChanges.Channel, p))
        ];
        if (notifications.Count > 0)
        {
            _pending.AddOrUpdate(context, notifications);
        }
    }

    private IEnumerable<Notification> Take(DbContext context)
    {
        if (context != null && _pending.TryGetValue(context, out var notifications))
        {
            _pending.Remove(context);
            return notifications;
        }

        return [];
    }
}

public sealed class ChangeNotificationListener(IConfiguration configuration, IMemoryCache memoryCache, IServiceProvider services, ILogger<ChangeNotificationListener> logger) : BackgroundService
{
    private readonly IConfiguration _configuration = configuration;
    private readonly IMemoryCache _memoryCache = memoryCache;
    private readonly IServiceProvider _services = services;
    private readonly ILogger<ChangeNotificationListener> _logger = logger;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var connectionString = _configuration.GetConnectionString("DefaultConnection");
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await using var connection = new NpgsqlConnection(connectionString);
                await connection.OpenAsync(stoppingToken);
                connection.Notification += (_, e) => Handle(e.Payload);
                await using (var listen = new NpgsqlCommand($"LISTEN {ChangeTopics.Channel}", connection))
                {
                    await listen.ExecuteNonQueryAsync(stoppingToken);
                }

                _logger.LogInformation("Listening for configuration changes on channel {Channel}", ChangeTopics.Channel);
                while (!stoppingToken.IsCancellationRequested)
                {
                    await connection.WaitAsync(stoppingToken);
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Change notification listener failed; retrying in 10 seconds");
                await Task.Delay(TimeSpan.FromSeconds(10), stoppingToken);
            }
        }
    }

    private void Handle(string topic)
    {
        _logger.LogInformation("Change notification received: {Topic}", topic);
        switch (topic)
        {
            case ChangeTopics.Settings:
                (_configuration as IConfigurationRoot)?.Reload();
                ReloadLanguages(); // the default language is a setting
                break;
            case ChangeTopics.Localization:
                (_memoryCache as MemoryCache)?.Clear();
                ReloadLanguages();
                break;
            case ChangeTopics.Permissions:
                _memoryCache.Remove(PermissionNames.CacheKey);
                break;
        }
    }

    private void ReloadLanguages()
    {
        try
        {
            LocalizationRuntime.Reload(_services);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Could not reload the languages");
        }
    }
}
