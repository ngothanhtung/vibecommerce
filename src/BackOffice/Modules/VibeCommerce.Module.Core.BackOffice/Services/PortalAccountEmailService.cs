using System;
using System.Net;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Localization;
using Microsoft.Extensions.Logging;
using VibeCommerce.Infrastructure;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Core.Services;

namespace VibeCommerce.Module.Core.BackOffice.Services;

/// <summary>
/// Invitation and password reset emails of portal accounts (vendor users, shippers). The link goes to the portal on the
/// theme storefront: <c>{FrontStore:BaseUrl}/vendor/reset-password?email=&amp;code=</c> (or <c>/shipper/…</c>), base URL
/// from configuration, never from the request.
/// </summary>
public interface IPortalAccountEmailService
{
    Task<Result> SendInvite(User user);

    Task<Result> SendPasswordReset(User user);
}

public class PortalAccountEmailService(UserManager<User> userManager, IEmailSender emailSender, IConfiguration configuration,
    IStringLocalizerFactory localizerFactory, ILogger<PortalAccountEmailService> logger) : IPortalAccountEmailService
{
    public const string NoBaseUrl = "The store address (FrontStore:BaseUrl) is not configured, so the email could not be sent.";

    private readonly UserManager<User> _userManager = userManager;
    private readonly IEmailSender _emailSender = emailSender;
    private readonly IConfiguration _configuration = configuration;
    private readonly IStringLocalizer _localizer = localizerFactory.Create(null);
    private readonly ILogger<PortalAccountEmailService> _logger = logger;

    public Task<Result> SendInvite(User user) => Send(user, invite: true);

    public Task<Result> SendPasswordReset(User user) => Send(user, invite: false);

    private async Task<Result> Send(User user, bool invite)
    {
        var audience = AccountTypes.Audience(user.AccountType);
        if (Array.IndexOf(AccountAudiences.Portals, audience) < 0)
        {
            return Result.Fail("This account belongs to neither the seller portal nor the shipper portal.");
        }

        var baseUrl = _configuration["FrontStore:BaseUrl"]?.TrimEnd('/');
        if (string.IsNullOrEmpty(baseUrl) || !Uri.TryCreate(baseUrl, UriKind.Absolute, out _))
        {
            return Result.Fail(NoBaseUrl);
        }

        var token = await _userManager.GeneratePasswordResetTokenAsync(user);
        var link = $"{baseUrl}{AccountAudiences.PortalPath(audience)}/reset-password?email={Uri.EscapeDataString(user.Email)}&code={PasswordResetCode.Encode(token)}"
            + (invite ? "&invite=1" : "");

        var shipper = user.AccountType == AccountType.Shipper;
        var name = WebUtility.HtmlEncode(user.FullName ?? user.Email);
        var href = WebUtility.HtmlEncode(link);
        var account = $"<b>{WebUtility.HtmlEncode(user.Email)}</b>";
        var greeting = $"<p>{_localizer["Hello {0},", name]}</p>";
        var validity = _localizer["The link is valid for one day."].Value;
        var (subject, body) = invite
            ? ((shipper ? _localizer["Your shipper portal account"] : _localizer["Your seller portal account"]).Value,
                greeting + $"<p>{(shipper ? _localizer["The store created the shipper portal account {0} for you.", account] : _localizer["The store created the seller portal account {0} for you.", account])}</p>"
                + $"<p>{_localizer["Set a password to get started:"]} <a href=\"{href}\">{href}</a></p><p>{validity}</p>")
            : ((shipper ? _localizer["Reset your shipper portal password"] : _localizer["Reset your seller portal password"]).Value,
                greeting + $"<p>{_localizer["The store sent you a link to reset your password."]}</p>"
                + $"<p>{_localizer["Set a new password:"]} <a href=\"{href}\">{href}</a></p><p>{validity} {_localizer["If you do not need it, ignore this email."]}</p>");
        try
        {
            await _emailSender.SendEmailAsync(user.Email, subject, body, true);
            return Result.Ok();
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Could not send the portal account email to user {UserId}", user.Id);
            return Result.Fail(StaffAccountEmailService.SendFailed);
        }
    }
}
