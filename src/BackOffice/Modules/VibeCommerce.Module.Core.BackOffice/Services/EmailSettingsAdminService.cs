using System;
using System.Linq;
using System.Net.Mail;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Localization;
using Microsoft.Extensions.Logging;
using VibeCommerce.Infrastructure;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Module.Core.BackOffice.ViewModels;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Core.Services;

namespace VibeCommerce.Module.Core.BackOffice.Services;

/// <summary>The outgoing mail server every host sends with. The password is never returned.</summary>
public interface IEmailSettingsAdminService
{
    EmailSettingsVm Get();

    /// <summary>An empty password keeps the saved one, unless the server or the mailbox changes.</summary>
    Task<Result> Save(EmailSettingsForm form);

    /// <summary>Sends a test email with the saved settings; the mail server's answer is the error.</summary>
    Task<Result> SendTest(string email);
}

public class EmailSettingsAdminService(IRepositoryWithTypedId<AppSetting, string> appSettingRepository, IConfiguration configuration,
    IEmailSender emailSender, IStringLocalizerFactory localizerFactory, ILogger<EmailSettingsAdminService> logger) : IEmailSettingsAdminService
{
    /// <summary>Length of AppSetting.Value.</summary>
    private const int MaxLength = 450;

    private readonly IRepositoryWithTypedId<AppSetting, string> _appSettingRepository = appSettingRepository;
    private readonly IConfiguration _configuration = configuration;
    private readonly IEmailSender _emailSender = emailSender;
    private readonly IStringLocalizer _localizer = localizerFactory.Create(null);
    private readonly ILogger<EmailSettingsAdminService> _logger = logger;

    public EmailSettingsVm Get()
    {
        var settings = EmailSettings.Read(_configuration);
        return new EmailSettingsVm(settings.SmtpServer, settings.SmtpPort, settings.SmtpUsername, !string.IsNullOrEmpty(settings.SmtpPassword), settings.SmtpAllowInsecure);
    }

    public async Task<Result> Save(EmailSettingsForm form)
    {
        var server = form?.SmtpServer?.Trim();
        var username = form?.SmtpUsername?.Trim();
        if (string.IsNullOrEmpty(server) || server.Length > MaxLength || Uri.CheckHostName(server) == UriHostNameType.Unknown)
        {
            return Result.Fail("Invalid SMTP server; use for example smtp.gmail.com.");
        }

        if (form.SmtpPort is < 1 or > 65535)
        {
            return Result.Fail("The SMTP port must be between 1 and 65535.");
        }

        if (username?.Length > MaxLength || !IsEmail(username))
        {
            return Result.Fail("The user name must be an email address because it is also the sender address.");
        }

        if (form.SmtpPassword?.Length > MaxLength)
        {
            return Result.Fail("The SMTP password is too long.");
        }

        var password = form.SmtpPassword;
        if (string.IsNullOrEmpty(password))
        {
            // Otherwise the saved password could be sent to a server of somebody else's choice.
            var current = EmailSettings.Read(_configuration);
            var sameMailbox = string.Equals(current.SmtpServer, server, StringComparison.OrdinalIgnoreCase)
                && string.Equals(current.SmtpUsername, username, StringComparison.OrdinalIgnoreCase);
            if (!sameMailbox || string.IsNullOrEmpty(current.SmtpPassword))
            {
                return Result.Fail("Enter the SMTP password.");
            }

            password = current.SmtpPassword;
        }

        var values = new EmailSettings { SmtpServer = server, SmtpPort = form.SmtpPort, SmtpUsername = username, SmtpPassword = password, SmtpAllowInsecure = form.SmtpAllowInsecure }.ToAppSettings();
        var keys = values.Keys.ToList();
        var existing = await _appSettingRepository.Query().Where(x => keys.Contains(x.Id)).ToDictionaryAsync(x => x.Id);
        foreach (var (key, value) in values)
        {
            if (existing.TryGetValue(key, out var row))
            {
                row.Value = value;
            }
            else
            {
                _appSettingRepository.Add(new AppSetting(key) { Module = "EmailSenderSmpt", IsVisibleInCommonSettingPage = false, Value = value });
            }
        }

        await _appSettingRepository.SaveChangesAsync();
        ((IConfigurationRoot)_configuration).Reload();
        return Result.Ok();
    }

    public async Task<Result> SendTest(string email)
    {
        email = email?.Trim();
        if (!IsEmail(email))
        {
            return Result.Fail("The address for the test email is invalid.");
        }

        if (!Get().HasPassword)
        {
            return Result.Fail("Save the SMTP settings before sending a test.");
        }

        try
        {
            await _emailSender.SendEmailAsync(email, _localizer["Test email from the store"], _localizer["The store's email settings work."]);
            return Result.Ok();
        }
        catch (Exception e)
        {
            _logger.LogWarning(e, "The test email could not be sent.");
            return Result.Fail($"The email could not be sent: {e.Message}");
        }
    }

    private static bool IsEmail(string value) => MailAddress.TryCreate(value, out var address) && address.Address == value;
}
