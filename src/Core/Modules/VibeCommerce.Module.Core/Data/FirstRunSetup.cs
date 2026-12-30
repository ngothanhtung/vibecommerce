using System.Linq;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using VibeCommerce.Module.Core.Models;

namespace VibeCommerce.Module.Core.Data;

/// <summary>
/// Marks a database the migrator has just created, so the admin app opens its setup wizard (/setup) for the first
/// administrator who signs in. A database without the setting is an existing store: nobody is sent to the wizard.
/// </summary>
public static class FirstRunSetup
{
    public const string PendingKey = "Setup.Pending";

    /// <summary>Called by the migrator, only when the database had no migration before.</summary>
    public static void MarkPending(VibeDbContext db)
    {
        if (!db.Set<AppSetting>().Any(x => x.Id == PendingKey))
        {
            db.Set<AppSetting>().Add(new AppSetting(PendingKey) { Module = "Core", IsVisibleInCommonSettingPage = false, Value = "true" });
            db.SaveChanges();
        }
    }

    public static bool IsPending(IConfiguration configuration) => configuration.GetValue(PendingKey, false);
}
