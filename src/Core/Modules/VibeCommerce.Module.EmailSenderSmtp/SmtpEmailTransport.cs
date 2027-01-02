using System;
using System.IO;
using System.Net.Sockets;
using System.Threading;
using System.Threading.Tasks;
using MailKit;
using MailKit.Net.Smtp;
using MailKit.Security;
using Microsoft.Extensions.Configuration;
using MimeKit;
using VibeCommerce.Module.Core.Emails;
using VibeCommerce.Module.Core.Services;

namespace VibeCommerce.Module.EmailSenderSmtp;

/// <summary>
/// Sends the queued emails through the store's SMTP server and sorts what can go wrong: what certainly did not arrive may be
/// tried again, what may have arrived must not be.
/// </summary>
public class SmtpEmailTransport(IConfiguration configuration) : IEmailTransport
{
    private readonly EmailSettings _settings = EmailSettings.Read(configuration);

    public string Name => "smtp";

    public bool IsConfigured => _settings.IsComplete;

    public async Task<EmailSendResult> Send(EmailMessage message, CancellationToken cancellationToken)
    {
        MimeMessage mime;
        try
        {
            mime = SmtpConnection.Message(_settings, message.To, message.Subject, message.Text, message.Html, message.MessageId);
        }
        catch (ParseException)
        {
            return new EmailSendResult(EmailSendOutcome.Rejected, ErrorCode: "recipient-invalid");
        }

        using var client = new SmtpClient { Timeout = 30_000 };
        try
        {
            await SmtpConnection.Open(client, _settings, cancellationToken);
        }
        catch (Exception ex) when (ex is AuthenticationException or ServiceNotAuthenticatedException)
        {
            return new EmailSendResult(EmailSendOutcome.NotAuthenticated, ErrorCode: "smtp-authentication", Detail: ex.Message);
        }
        catch (Exception ex) when (ex is OperationCanceledException or TimeoutException)
        {
            return new EmailSendResult(EmailSendOutcome.Retry, ErrorCode: "smtp-timeout");
        }
        catch (Exception ex) when (ex is SslHandshakeException or NotSupportedException)
        {
            return new EmailSendResult(EmailSendOutcome.Retry, ErrorCode: "smtp-tls", Detail: ex.Message);
        }
        catch (SmtpCommandException ex)
        {
            return new EmailSendResult(EmailSendOutcome.Retry, ErrorCode: $"smtp-{(int)ex.StatusCode}", Detail: ex.Message);
        }
        catch (Exception ex) when (ex is SocketException or IOException or ProtocolException)
        {
            return new EmailSendResult(EmailSendOutcome.Retry, ErrorCode: "smtp-connection", Detail: ex.Message);
        }

        var request = new Request(mime);
        SendResult sent;
        try
        {
            sent = await client.SendAsync(FormatOptions.Default, request, cancellationToken);
        }
        catch (SmtpCommandException ex) when (ex.StatusCode == SmtpStatusCode.AuthenticationRequired)
        {
            return new EmailSendResult(EmailSendOutcome.NotAuthenticated, ErrorCode: "smtp-authentication", Detail: ex.Message);
        }
        catch (ServiceNotAuthenticatedException ex)
        {
            return new EmailSendResult(EmailSendOutcome.NotAuthenticated, ErrorCode: "smtp-authentication", Detail: ex.Message);
        }
        catch (SmtpCommandException ex)
        {
            // The server answered, so the result is certain: 4xx later, 5xx never.
            var code = (int)ex.StatusCode;
            return new EmailSendResult(code >= 500 ? EmailSendOutcome.Rejected : EmailSendOutcome.Retry, ErrorCode: $"smtp-{code}", Detail: ex.Message);
        }
        catch (Exception ex) when (ex is OperationCanceledException or TimeoutException or SocketException or IOException or ProtocolException or ServiceNotConnectedException)
        {
            // Before the content the server cannot have taken the email; from then on it may have, whatever we got to hear.
            return request.Started
                ? new EmailSendResult(EmailSendOutcome.Unknown, mime.MessageId, "smtp-connection-lost")
                : new EmailSendResult(EmailSendOutcome.Retry, ErrorCode: "smtp-connection");
        }

        try
        {
            await client.DisconnectAsync(true, cancellationToken);
        }
        catch (Exception)
        {
            // The server has the email: a failed goodbye changes nothing.
        }

        return new EmailSendResult(EmailSendOutcome.Accepted, mime.MessageId, Detail: sent.ResponseText);
    }

    private sealed class Request(MimeMessage message) : SmtpSendRequest(message)
    {
        /// <summary>From here on, a lost connection leaves the result open (see <see cref="ISendRequest.OnStarted"/>).</summary>
        public bool Started { get; private set; }

        public override void OnStarted(IMailTransport transport) => Started = true;
    }
}
