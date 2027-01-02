using System;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Localization;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Core.Services;

namespace VibeCommerce.Module.Core.Emails;

/// <summary>
/// Invitations and password resets of every kind of account. The code in the link is made when the email is sent, so it is in
/// no table and no log; the page it opens comes from the configuration, never from the request (a forged Host header would
/// send the code elsewhere).
/// </summary>
public interface IAccountEmails
{
    /// <summary>To set the first password. <paramref name="page"/>: absolute address of the page that reads the link.</summary>
    Task<EmailDelivery> SendInvite(User user, string page);

    /// <param name="locale">Language of whoever asks, when that is the account's owner.</param>
    Task<EmailDelivery> SendPasswordReset(User user, string page, string locale = null);
}

public sealed record AccountEmailData(AccountType AccountType, string Page);

public class AccountEmails(IEmailQueue queue) : IAccountEmails
{
    private readonly IEmailQueue _queue = queue;

    public Task<EmailDelivery> SendInvite(User user, string page) => Send(user, page, EmailTypes.AccountInvitation, "invite", TimeSpan.FromHours(24), null);

    public Task<EmailDelivery> SendPasswordReset(User user, string page, string locale = null) =>
        Send(user, page, EmailTypes.PasswordReset, "reset", TimeSpan.FromHours(1), locale);

    private Task<EmailDelivery> Send(User user, string page, string type, string purpose, TimeSpan expiresAfter, string locale) => _queue.Send(new EmailRequest
    {
        Key = $"user:{user.Id}:{purpose}:{Guid.NewGuid():N}:account",
        Type = type,
        RecipientUserId = user.Id,
        RecipientEmail = user.Email,
        Locale = locale,
        BusinessType = "user",
        BusinessId = user.Id,
        Data = new AccountEmailData(user.AccountType, page),
        ExpiresAfter = expiresAfter,
        // Several clicks while the first email still waits make one email.
        ReuseWaiting = true
    });
}

/// <summary>Addresses of this installation's web sites, from the configuration; null when they are not set.</summary>
public static class SiteAddress
{
    public static string Shop(IConfiguration configuration) => Read(configuration["FrontStore:BaseUrl"]);

    public static string BackOffice(IConfiguration configuration) => Read(configuration["BackOffice:BaseUrl"]);

    private static string Read(string address) =>
        Uri.TryCreate(address, UriKind.Absolute, out var uri) && uri.Scheme is "https" or "http" ? address.TrimEnd('/') : null;
}

/// <summary>The account as it is when the email is sent decides whether the link is still right.</summary>
public abstract class AccountEmailTemplate(UserManager<User> userManager, EmailWriter writer, IStringLocalizerFactory localizerFactory) : EmailTemplate<AccountEmailData>
{
    private readonly UserManager<User> _userManager = userManager;

    public override EmailLane Lane => EmailLane.Critical;

    protected EmailWriter Writer { get; } = writer;

    protected IStringLocalizer Localizer { get; } = localizerFactory.Create(null);

    protected override async Task<EmailContent> Render(EmailJob job, AccountEmailData data, CancellationToken cancellationToken)
    {
        var user = await _userManager.FindByIdAsync(job.RecipientUserId.ToString());
        if (user is not { IsActive: true, IsDeleted: false } || user.AccountType != data.AccountType)
        {
            return EmailContent.Skip("account-closed");
        }

        if (!string.Equals(user.Email, job.RecipientEmail, StringComparison.OrdinalIgnoreCase))
        {
            return EmailContent.Skip("address-changed");
        }

        if (WhyNot(user) is { } reason)
        {
            return EmailContent.Skip(reason);
        }

        var token = await _userManager.GeneratePasswordResetTokenAsync(user);
        // The customers' page has always read the code as it is; the others read it in Base64Url.
        var code = user.AccountType == AccountType.Customer ? Uri.EscapeDataString(token) : PasswordResetCode.Encode(token);
        var link = $"{data.Page}{(data.Page.Contains('?') ? '&' : '?')}email={Uri.EscapeDataString(user.Email)}&code={code}";
        return await Write(user, link);
    }

    protected virtual string WhyNot(User user) => null;

    protected abstract Task<EmailContent> Write(User user, string link);

    protected static string NameOf(User user) => string.IsNullOrWhiteSpace(user.FullName) ? user.Email : user.FullName;
}

public class AccountInvitationEmailTemplate(UserManager<User> userManager, EmailWriter writer, IStringLocalizerFactory localizerFactory)
    : AccountEmailTemplate(userManager, writer, localizerFactory)
{
    public override string Type => EmailTypes.AccountInvitation;

    protected override string WhyNot(User user) => user.PasswordHash == null ? null : "invitation-accepted";

    protected override Task<EmailContent> Write(User user, string link)
    {
        var (subject, text) = user.AccountType switch
        {
            AccountType.Shipper => (Localizer["Your shipper portal account"], Localizer["The store created the shipper portal account {0} for you.", user.Email]),
            AccountType.Vendor => (Localizer["Your seller portal account"], Localizer["The store created the seller portal account {0} for you.", user.Email]),
            _ => (Localizer["Invitation to manage the store"], Localizer["You have been invited to manage the store with the account {0}.", user.Email])
        };
        return Writer.Notice(subject, NameOf(user), [text, Localizer["Set a password to get started:"]], null, link + "&invite=1", Localizer["Set a password"],
            [Localizer["The link is valid for one day."]]);
    }
}

public class PasswordResetEmailTemplate(UserManager<User> userManager, EmailWriter writer, IStringLocalizerFactory localizerFactory)
    : AccountEmailTemplate(userManager, writer, localizerFactory)
{
    public override string Type => EmailTypes.PasswordReset;

    protected override Task<EmailContent> Write(User user, string link)
    {
        var (subject, text) = user.AccountType switch
        {
            AccountType.Shipper => (Localizer["Reset your shipper portal password"], Localizer["Here is the link to reset your password."]),
            AccountType.Vendor => (Localizer["Reset your seller portal password"], Localizer["Here is the link to reset your password."]),
            AccountType.Staff => (Localizer["Reset your back office password"], Localizer["You (or an administrator) asked to reset your back office password."]),
            _ => (Localizer["Reset password"], Localizer["Here is the link to reset your password."])
        };
        return Writer.Notice(subject, NameOf(user), [text], null, link, Localizer["Set a new password"],
            [Localizer["The link is valid for one day."], Localizer["If you did not ask for this, ignore this email."]]);
    }
}
