using System;
using System.Threading.Tasks;
using Microsoft.Extensions.Configuration;
using VibeCommerce.Infrastructure;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.Emails;
using VibeCommerce.Module.Core.Models;

namespace VibeCommerce.Module.Core.BackOffice.Services;

/// <summary>
/// Invitation and password reset emails of portal accounts (vendor users, shippers). The link goes to the portal on the
/// theme storefront: <c>{FrontStore:BaseUrl}/vendor/reset-password?email=&amp;code=</c> (or <c>/shipper/…</c>), base URL
/// from configuration, never from the request.
/// </summary>
public interface IPortalAccountEmailService
{
    Task<Result<EmailDelivery>> SendInvite(User user);

    Task<Result<EmailDelivery>> SendPasswordReset(User user);
}

public class PortalAccountEmailService(IAccountEmails accountEmails, IConfiguration configuration) : IPortalAccountEmailService
{
    public const string NoBaseUrl = "The store address (FrontStore:BaseUrl) is not configured, so the email could not be sent.";

    private readonly IAccountEmails _accountEmails = accountEmails;
    private readonly IConfiguration _configuration = configuration;

    public Task<Result<EmailDelivery>> SendInvite(User user) => Send(user, invite: true);

    public Task<Result<EmailDelivery>> SendPasswordReset(User user) => Send(user, invite: false);

    private async Task<Result<EmailDelivery>> Send(User user, bool invite)
    {
        var audience = AccountTypes.Audience(user.AccountType);
        if (Array.IndexOf(AccountAudiences.Portals, audience) < 0)
        {
            return Result.Fail<EmailDelivery>("This account belongs to neither the seller portal nor the shipper portal.");
        }

        if (SiteAddress.Shop(_configuration) is not { } site)
        {
            return Result.Fail<EmailDelivery>(NoBaseUrl);
        }

        var page = site + AccountAudiences.PortalPath(audience) + "/reset-password";
        return StaffAccountEmailService.Checked(invite ? await _accountEmails.SendInvite(user, page) : await _accountEmails.SendPasswordReset(user, page));
    }
}
