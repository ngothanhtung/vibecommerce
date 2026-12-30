using System.Linq;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using VibeCommerce.Module.Core.Models;

namespace VibeCommerce.Module.Core.Data;

/// <summary>
/// Prepares a database the migrator has just created: marks it, so the admin app opens its setup wizard (/setup) for
/// the first administrator who signs in, and sets the default language. A database without the mark is an existing
/// store: nobody is sent to the wizard.
/// </summary>
public static class FirstRunSetup
{
    public const string PendingKey = "Setup.Pending";

    /// <summary>Default language of a new store.</summary>
    public const string DefaultLanguage = "en-US";

    private static readonly string[] LanguageKeys = ["Global.DefaultCultureUI", "Global.DefaultCultureAdminUI"];

    /// <summary>Called by the migrator, only when the database had no migration before.</summary>
    public static void MarkPending(VibeDbContext db)
    {
        if (!db.Set<AppSetting>().Any(x => x.Id == PendingKey))
        {
            db.Set<AppSetting>().Add(new AppSetting(PendingKey) { Module = "Core", IsVisibleInCommonSettingPage = false, Value = "true" });
            db.SaveChanges();
        }
    }

    /// <summary>
    /// Called by the migrator, only when the database had no migration before. The migrations leave vi-VN (the former
    /// default), so that upgrading an existing store never changes its content language and URLs.
    /// </summary>
    public static void SetDefaultLanguage(VibeDbContext db)
    {
        foreach (var setting in db.Set<AppSetting>().Where(x => LanguageKeys.Contains(x.Id)))
        {
            setting.Value = DefaultLanguage;
        }

        db.SaveChanges();
    }

    public static bool IsPending(IConfiguration configuration) => configuration.GetValue(PendingKey, false);
}
