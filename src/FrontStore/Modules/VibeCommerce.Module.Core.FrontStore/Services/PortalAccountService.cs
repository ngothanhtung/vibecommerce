using System;
using System.Globalization;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Logging;
using VibeCommerce.Module.Core.Emails;
using VibeCommerce.Module.Core.Models;

namespace VibeCommerce.Module.Core.FrontStore.Services;

/// <summary>
/// Password of vendor and shipper accounts (the portals on the storefront hosts). Each call names the account type, so a
/// vendor's reset link never works for a customer account and the reverse; staff accounts reset in the back office only.
/// </summary>
public interface IPortalAccountService
{
    /// <summary>
    /// Emails a link to <paramref name="page"/> (an address from the configuration) to an active account of
    /// <paramref name="type"/>; does nothing (silently) otherwise.
    /// </summary>
    Task SendPasswordReset(AccountType type, string email, string page);

    Task<IdentityResult> ResetPassword(AccountType type, string email, string code, string newPassword);

    /// <summary>Changes the password of the signed-in portal account (renews its security stamp: other sessions end).</summary>
    Task<IdentityResult> ChangePassword(long userId, AccountType type, string currentPassword, string newPassword);
}

public class PortalAccountService(
    UserManager<User> userManager,
    IAccountEmails accountEmails,
    ILogger<PortalAccountService> logger) : IPortalAccountService
{
    private readonly UserManager<User> _userManager = userManager;
    private readonly IAccountEmails _accountEmails = accountEmails;
    private readonly ILogger<PortalAccountService> _logger = logger;

    public static bool IsPortal(AccountType type) => type is AccountType.Vendor or AccountType.Shipper;

    public async Task SendPasswordReset(AccountType type, string email, string page)
    {
        var user = await Find(type, email);
        if (user == null)
        {
            return;
        }

        if (page == null)
        {
            _logger.LogError("No password reset email was sent: the address of the store (FrontStore:BaseUrl) is not configured");
            return;
        }

        // Callers answer the same either way (a failure must not reveal that the account exists).
        await _accountEmails.SendPasswordReset(user, page, CultureInfo.CurrentUICulture.Name);
    }

    public async Task<IdentityResult> ResetPassword(AccountType type, string email, string code, string newPassword)
    {
        var user = await Find(type, email);
        return user == null
            ? IdentityResult.Failed(_userManager.ErrorDescriber.InvalidToken())
            : await _userManager.ResetPasswordAsync(user, code, newPassword);
    }

    public async Task<IdentityResult> ChangePassword(long userId, AccountType type, string currentPassword, string newPassword)
    {
        var user = await _userManager.FindByIdAsync(userId.ToString());
        if (user == null || user.AccountType != type || !IsPortal(type) || !user.IsActive || user.IsDeleted)
        {
            return IdentityResult.Failed(_userManager.ErrorDescriber.DefaultError());
        }

        return await _userManager.ChangePasswordAsync(user, currentPassword ?? "", newPassword ?? "");
    }

    private async Task<User> Find(AccountType type, string email)
    {
        if (!IsPortal(type) || string.IsNullOrWhiteSpace(email))
        {
            return null;
        }

        var user = await _userManager.FindByEmailAsync(email.Trim());
        return user is { IsActive: true, IsDeleted: false } && user.AccountType == type ? user : null;
    }
}
