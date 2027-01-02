using System.Threading.Tasks;
using Microsoft.Extensions.Configuration;
using VibeCommerce.Infrastructure;
using VibeCommerce.Module.Core.Emails;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Core.Services;

namespace VibeCommerce.Module.Core.BackOffice.Services;

/// <summary>
/// Emails of staff accounts: the invitation of a new staff member and password resets, both linking to the back-office app's
/// <c>/reset-password</c> page (base URL from setting <c>BackOffice:BaseUrl</c>; never from the request, so a forged Host
/// header cannot redirect the link).
/// </summary>
public interface IStaffAccountEmailService
{
    Task<Result<EmailDelivery>> SendInvite(User user);

    Task<Result<EmailDelivery>> SendPasswordReset(User user);

    /// <summary>Decodes the code of a reset link; null when it is malformed.</summary>
    string DecodeCode(string code);
}

public class StaffAccountEmailService(IAccountEmails accountEmails, IConfiguration configuration) : IStaffAccountEmailService
{
    public const string NoBaseUrl = "The admin address (BackOffice:BaseUrl) is not configured, so the email could not be sent.";
    public const string SendFailed = "The email could not be sent; check the store's email settings.";

    private readonly IAccountEmails _accountEmails = accountEmails;
    private readonly IConfiguration _configuration = configuration;

    public Task<Result<EmailDelivery>> SendInvite(User user) => Send(user, invite: true);

    public Task<Result<EmailDelivery>> SendPasswordReset(User user) => Send(user, invite: false);

    public string DecodeCode(string code) => PasswordResetCode.Decode(code);

    private async Task<Result<EmailDelivery>> Send(User user, bool invite)
    {
        if (SiteAddress.BackOffice(_configuration) is not { } site)
        {
            return Result.Fail<EmailDelivery>(NoBaseUrl);
        }

        var page = site + "/reset-password";
        return Checked(invite ? await _accountEmails.SendInvite(user, page) : await _accountEmails.SendPasswordReset(user, page));
    }

    internal static Result<EmailDelivery> Checked(EmailDelivery delivery) => delivery.Success ? Result.Ok(delivery) : Result.Fail<EmailDelivery>(SendFailed);
}
