using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Security;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Threading.Tasks;
using MailKit.Security;
using Microsoft.Extensions.Configuration;
using VibeCommerce.Module.EmailSenderSmtp;
using Xunit;

namespace VibeCommerce.Module.Core.Tests.Services;

/// <summary>The password of the mailbox only goes to a mail server that proves who it is.</summary>
public class SmtpEmailSenderTests
{
    [Fact]
    public async Task A_server_with_a_certificate_nobody_vouches_for_never_gets_the_password()
    {
        using var server = new MailServer(offersTls: true);
        await Assert.ThrowsAsync<SslHandshakeException>(() => Sender(server).SendEmailAsync("a@example.com", "Hi", "Hello"));
        Assert.DoesNotContain(await server.Received(), x => x.StartsWith("AUTH"));
    }

    [Fact]
    public async Task A_server_that_hides_TLS_never_gets_the_password()
    {
        using var server = new MailServer(offersTls: false);
        await Assert.ThrowsAsync<NotSupportedException>(() => Sender(server).SendEmailAsync("a@example.com", "Hi", "Hello"));
        Assert.DoesNotContain(await server.Received(), x => x.StartsWith("AUTH"));
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task The_store_can_allow_its_own_server(bool offersTls)
    {
        using var server = new MailServer(offersTls);
        await Sender(server, allowInsecure: true).SendEmailAsync("a@example.com", "Hi", "Hello");
        Assert.Contains(await server.Received(), x => x.StartsWith("AUTH"));
    }

    private static EmailSender Sender(MailServer server, bool allowInsecure = false) => new(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string>
    {
        ["SmtpServer"] = "127.0.0.1",
        ["SmtpPort"] = server.Port.ToString(),
        ["SmtpUsername"] = "shop@example.com",
        ["SmtpPassword"] = "secret",
        ["SmtpAllowInsecure"] = allowInsecure ? "true" : "false"
    }).Build());

    /// <summary>Enough SMTP for one email, with a self-signed certificate.</summary>
    private sealed class MailServer : IDisposable
    {
        private readonly TcpListener _listener = new(IPAddress.Loopback, 0);
        private readonly List<string> _lines = [];
        private readonly Task _session;

        public MailServer(bool offersTls)
        {
            _listener.Start();
            _session = Serve(offersTls);
        }

        public int Port => ((IPEndPoint)_listener.LocalEndpoint).Port;

        /// <summary>What the client said, once it has hung up.</summary>
        public async Task<IReadOnlyList<string>> Received()
        {
            await _session.WaitAsync(TimeSpan.FromSeconds(10));
            return _lines;
        }

        public void Dispose() => _listener.Dispose();

        private async Task Serve(bool offersTls)
        {
            using var client = await _listener.AcceptTcpClientAsync();
            Stream stream = client.GetStream();
            try
            {
                await Talk(stream, "220 test", offersTls);
                if (_lines[^1] == "STARTTLS")
                {
                    using var certificate = Certificate();
                    var tls = new SslStream(stream);
                    await tls.AuthenticateAsServerAsync(certificate);
                    await Talk(tls, null, offersTls: false);
                }
            }
            catch (Exception ex) when (ex is IOException or System.Security.Authentication.AuthenticationException)
            {
                // The client hung up.
            }
        }

        private async Task Talk(Stream stream, string greeting, bool offersTls)
        {
            var reader = new StreamReader(stream, leaveOpen: true);
            var writer = new StreamWriter(stream, leaveOpen: true) { NewLine = "\r\n", AutoFlush = true };
            if (greeting != null)
            {
                await writer.WriteLineAsync(greeting);
            }

            var inData = false;
            while (await reader.ReadLineAsync() is { } line)
            {
                _lines.Add(line);
                if (inData)
                {
                    inData = line != ".";
                    if (!inData)
                    {
                        await writer.WriteLineAsync("250 ok");
                    }

                    continue;
                }

                inData = line == "DATA";
                await writer.WriteLineAsync(line.Split(' ')[0] switch
                {
                    "EHLO" => "250-test\r\n" + (offersTls ? "250-STARTTLS\r\n" : "") + "250 AUTH PLAIN",
                    "STARTTLS" => "220 go",
                    "AUTH" => "235 ok",
                    "DATA" => "354 go",
                    "QUIT" => "221 bye",
                    _ => "250 ok"
                });
                if (line is "STARTTLS" or "QUIT")
                {
                    return;
                }
            }
        }

        private static X509Certificate2 Certificate()
        {
            using var key = RSA.Create(2048);
            var request = new CertificateRequest("CN=127.0.0.1", key, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
            using var certificate = request.CreateSelfSigned(DateTimeOffset.UtcNow.AddDays(-1), DateTimeOffset.UtcNow.AddDays(1));
            return X509CertificateLoader.LoadPkcs12(certificate.Export(X509ContentType.Pfx), null);
        }
    }
}
