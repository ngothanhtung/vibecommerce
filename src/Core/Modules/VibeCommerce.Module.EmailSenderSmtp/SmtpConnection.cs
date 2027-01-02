using System.Threading;
using System.Threading.Tasks;
using MailKit.Net.Smtp;
using MailKit.Security;
using MimeKit;
using VibeCommerce.Module.Core.Services;

namespace VibeCommerce.Module.EmailSenderSmtp;

/// <summary>What the queue and the test email of the settings page have in common.</summary>
internal static class SmtpConnection
{
    /// <summary>Throws <see cref="ParseException"/> when an address is not one.</summary>
    public static MimeMessage Message(EmailSettings settings, string to, string subject, string text, string html, string messageId = null)
    {
        var message = new MimeMessage();
        var from = MailboxAddress.Parse(settings.FromAddress);
        from.Name = settings.FromName;
        message.From.Add(from);
        message.To.Add(MailboxAddress.Parse(to));
        if (!string.IsNullOrEmpty(settings.SmtpReplyTo))
        {
            message.ReplyTo.Add(MailboxAddress.Parse(settings.SmtpReplyTo));
        }

        message.Subject = subject;
        message.Body = new BodyBuilder { TextBody = text, HtmlBody = html }.ToMessageBody();
        if (messageId != null)
        {
            message.MessageId = $"{messageId}@{from.Domain}";
        }

        return message;
    }

    /// <summary>Connects and signs in.</summary>
    public static async Task Open(SmtpClient client, EmailSettings settings, CancellationToken cancellationToken = default)
    {
        // The certificate is checked, but not whether it was revoked: that needs another server to answer, like HttpClient's default.
        client.CheckCertificateRevocation = false;
        if (settings.SmtpAllowInsecure)
        {
            client.ServerCertificateValidationCallback = (s, c, h, e) => true;
        }

        // Port 465 is TLS from the start; the others (587) switch with STARTTLS. The password is only sent over TLS, unless
        // the store allows otherwise: "TLS when offered" would let anyone in between hide the offer.
        var security = settings.SmtpPort == 465 ? SecureSocketOptions.SslOnConnect
            : settings.SmtpAllowInsecure ? SecureSocketOptions.StartTlsWhenAvailable
            : SecureSocketOptions.StartTls;
        await client.ConnectAsync(settings.SmtpServer, settings.SmtpPort, security, cancellationToken);

        // No OAuth2 token here.
        client.AuthenticationMechanisms.Remove("XOAUTH2");

        // A mail server of your own may know the store by its address instead of a name and password.
        if (!string.IsNullOrEmpty(settings.SmtpUsername))
        {
            await client.AuthenticateAsync(settings.SmtpUsername, settings.SmtpPassword ?? "", cancellationToken);
        }
    }
}
