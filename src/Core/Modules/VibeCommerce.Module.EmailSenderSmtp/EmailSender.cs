using System.Threading.Tasks; 
using MailKit;
using MailKit.Net.Smtp;
using MailKit.Security;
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
        // The certificate is checked, but not whether it was revoked: that needs another server to answer, like HttpClient's default.
        client.CheckCertificateRevocation = false;
        if (_emailConfig.SmtpAllowInsecure)
        {
            client.ServerCertificateValidationCallback = (s, c, h, e) => true;
        }

        // Port 465 is TLS from the start; the others (587) switch with STARTTLS. The password is only sent over TLS, unless
        // the store allows otherwise: "TLS when offered" would let anyone in between hide the offer.
        var security = _emailConfig.SmtpPort == 465 ? SecureSocketOptions.SslOnConnect
            : _emailConfig.SmtpAllowInsecure ? SecureSocketOptions.StartTlsWhenAvailable
            : SecureSocketOptions.StartTls;
        await client.ConnectAsync(_emailConfig.SmtpServer, _emailConfig.SmtpPort, security);

        // Note: since we don't have an OAuth2 token, disable
        // the XOAUTH2 authentication mechanism.
        client.AuthenticationMechanisms.Remove("XOAUTH2");

        // Note: only needed if the SMTP server requires authentication
        await client.AuthenticateAsync(_emailConfig.SmtpUsername, _emailConfig.SmtpPassword);

        await client.SendAsync(message);
        await client.DisconnectAsync(true);
    }
}
