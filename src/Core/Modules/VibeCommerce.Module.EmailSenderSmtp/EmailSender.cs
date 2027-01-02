using System.Threading.Tasks;
using MailKit;
using MailKit.Net.Smtp;
using Microsoft.Extensions.Configuration;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Module.Core.Services;

namespace VibeCommerce.Module.EmailSenderSmtp;

/// <summary>Sends at once and throws what the mail server says: the test email, and the emails not moved to the queue yet.</summary>
public class EmailSender(IConfiguration config) : IEmailSender
{
    private readonly EmailSettings _emailConfig = EmailSettings.Read(config);

    public async Task SendEmailAsync(string email, string subject, string body, bool isHtml = false)
    {
        var message = SmtpConnection.Message(_emailConfig, email, subject, isHtml ? HtmlContent.ToTextEmail(body) : body, isHtml ? body : null);
        using var client = new SmtpClient { Timeout = 30_000 };
        await SmtpConnection.Open(client, _emailConfig);
        await client.SendAsync(message);
        await client.DisconnectAsync(true);
    }
}
