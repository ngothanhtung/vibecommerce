using System;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using VibeCommerce.Module.Core.Extensions;
using VibeCommerce.Module.Core.Models;

namespace VibeCommerce.Module.Core.Data;

/// <summary>
/// The administrator every new database starts with (<see cref="CoreSeedData"/>). Its password is public (source code, README),
/// so outside Development <see cref="VibeSignInManager{TUser}"/> refuses it and the migrator replaces it with
/// <c>Admin:InitialPassword</c>.
/// </summary>
public static class DefaultAdmin
{
    public const long UserId = 10;

    public const string Password = "1qazZAQ!";

    public enum Outcome
    {
        /// <summary>The administrator already has a password of their own (or is gone): nothing to do.</summary>
        AlreadyChanged,
        StillDefault,
        Replaced,
        Rejected
    }

    /// <summary>Replaces the public password, and only that one: a password somebody chose is never touched.</summary>
    public static async Task<(Outcome Outcome, string Error)> ReplacePassword(VibeDbContext db, string newPassword)
    {
        var admin = await db.Set<User>().SingleOrDefaultAsync(x => x.Id == UserId && !x.IsDeleted);
        var hasher = new PasswordHasher<User>();
        if (admin?.PasswordHash == null || hasher.VerifyHashedPassword(admin, admin.PasswordHash, Password) == PasswordVerificationResult.Failed)
        {
            return (Outcome.AlreadyChanged, null);
        }

        if (string.IsNullOrEmpty(newPassword))
        {
            return (Outcome.StillDefault, null);
        }

        var valid = await new StaffPasswordValidator().ValidateAsync(null, admin, newPassword);
        if (!valid.Succeeded)
        {
            return (Outcome.Rejected, valid.Errors.First().Description);
        }

        admin.PasswordHash = hasher.HashPassword(admin, newPassword);
        // Ends the sessions opened with the public password.
        admin.SecurityStamp = Guid.NewGuid().ToString();
        await db.SaveChangesAsync();
        return (Outcome.Replaced, null);
    }
}
