using System.Threading.Tasks; 
using MailKit;
using MailKit.Net.Smtp;
using Microsoft.Extensions.Configuration;
using MimeKit;
using MimeKit.Text;
using VibeCommerce.Module.Core.Services;

namespace VibeCommerce.Module.EmailSenderSmtp;

public class EmailSender : IEmailSender
{
    private readonly EmailSettings _emailConfig;

    public EmailSender(IConfiguration config)
    {
        _emailConfig = EmailSettings.Read(config);
    }

    public async Task SendEmailAsync(string email, string subject, string body, bool isHtml = false)
    {
        var message = new MimeMessage();
        message.From.Add(new MailboxAddress(_emailConfig.SmtpUsername, _emailConfig.SmtpUsername));
        message.To.Add(new MailboxAddress(email, email));
        message.Subject = subject;

        var textFormat = isHtml ? TextFormat.Html : TextFormat.Plain;
        message.Body = new TextPart(textFormat)
        {
            Text = body
        };

        using var client = new SmtpClient { Timeout = 30_000 };
        // Port 465 is TLS from the start; the others (587) switch with STARTTLS when the server offers it.
        // Accept all SSL certificates (in case the server supports STARTTLS)
        client.ServerCertificateValidationCallback = (s, c, h, e) => true;
        await client.ConnectAsync(_emailConfig.SmtpServer, _emailConfig.SmtpPort, useSsl: _emailConfig.SmtpPort == 465);

        // Note: since we don't have an OAuth2 token, disable
        // the XOAUTH2 authentication mechanism.
        client.AuthenticationMechanisms.Remove("XOAUTH2");

        // Note: only needed if the SMTP server requires authentication
        await client.AuthenticateAsync(_emailConfig.SmtpUsername, _emailConfig.SmtpPassword);

        await client.SendAsync(message);
        await client.DisconnectAsync(true);
    }
}
