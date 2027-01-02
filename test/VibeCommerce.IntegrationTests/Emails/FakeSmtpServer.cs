using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using MimeKit;

namespace VibeCommerce.IntegrationTests.Emails;

/// <summary>What the mail server of a test does with one email.</summary>
public enum SmtpAnswer
{
    Accept,

    /// <summary>451 after the content: later maybe.</summary>
    Busy,

    /// <summary>550 at the recipient: never.</summary>
    NoSuchMailbox,

    /// <summary>Reads the content and closes the connection without an answer.</summary>
    HangUpAfterContent,

    /// <summary>Takes the email and closes the connection before the goodbye.</summary>
    AcceptAndHangUp
}

/// <summary>A mail server on this machine without encryption: nothing ever leaves it.</summary>
public sealed class FakeSmtpServer : IDisposable
{
    private readonly TcpListener _listener = new(IPAddress.Loopback, 0);
    private readonly ConcurrentQueue<SmtpAnswer> _answers = new();
    private int _open;
    private int _mostOpen;
    private int _connections;

    public FakeSmtpServer()
    {
        _listener.Start();
        _ = Listen();
    }

    public int Port => ((IPEndPoint)_listener.LocalEndpoint).Port;

    /// <summary>What it does once <see cref="Answer"/>'s list is empty.</summary>
    public SmtpAnswer Default { get; set; } = SmtpAnswer.Accept;

    /// <summary>When set, it asks for a password and only takes this one.</summary>
    public string Password { get; set; }

    /// <summary>How long it thinks about an email.</summary>
    public TimeSpan Delay { get; set; }

    /// <summary>The emails whose content it read, whatever it answered.</summary>
    public ConcurrentQueue<MimeMessage> Received { get; } = [];

    public int Connections => _connections;

    public int MostAtOnce => _mostOpen;

    public void Answer(params SmtpAnswer[] answers) => Array.ForEach(answers, _answers.Enqueue);

    public IEnumerable<MimeMessage> To(string email) => Received.Where(x => x.To.Mailboxes.Single().Address == email);

    private async Task Listen()
    {
        while (true)
        {
            TcpClient client;
            try
            {
                client = await _listener.AcceptTcpClientAsync();
            }
            catch (Exception ex) when (ex is SocketException or ObjectDisposedException or InvalidOperationException)
            {
                return;
            }

            _ = Serve(client);
        }
    }

    private async Task Serve(TcpClient client)
    {
        Interlocked.Increment(ref _connections);
        InterlockedMax(Interlocked.Increment(ref _open));
        try
        {
            using (client)
            {
                await Talk(client.GetStream());
            }
        }
        catch (Exception ex) when (ex is IOException or ObjectDisposedException)
        {
            // The sender hung up.
        }
        finally
        {
            Interlocked.Decrement(ref _open);
        }
    }

    private async Task Talk(NetworkStream stream)
    {
        // Latin1 keeps every byte of the content as it came.
        using var reader = new StreamReader(stream, Encoding.Latin1);
        async Task Say(string line) => await stream.WriteAsync(Encoding.ASCII.GetBytes(line + "\r\n"));

        var answer = SmtpAnswer.Accept;
        await Say("220 fake ESMTP");
        while (await reader.ReadLineAsync() is { } line)
        {
            var command = line.Split(' ')[0].ToUpperInvariant();
            switch (command)
            {
                case "EHLO":
                    await Say(Password == null ? "250 fake" : "250-fake\r\n250 AUTH PLAIN");
                    break;
                case "AUTH":
                    var login = Encoding.UTF8.GetString(Convert.FromBase64String(line.Split(' ').Last()));
                    await Say(login.EndsWith("\0" + Password, StringComparison.Ordinal) ? "235 ok" : "535 5.7.8 not you");
                    break;
                case "MAIL":
                    answer = _answers.TryDequeue(out var next) ? next : Default;
                    await Say("250 ok");
                    break;
                case "RCPT":
                    await Say(answer == SmtpAnswer.NoSuchMailbox ? $"550 5.1.1 {line[8..]} is not here" : "250 ok");
                    break;
                case "DATA":
                    await Say("354 go on");
                    var content = new StringBuilder();
                    while (await reader.ReadLineAsync() is { } text && text != ".")
                    {
                        content.Append(text.StartsWith('.') ? text[1..] : text).Append("\r\n");
                    }

                    Received.Enqueue(await MimeMessage.LoadAsync(new MemoryStream(Encoding.Latin1.GetBytes(content.ToString()))));
                    await Task.Delay(Delay);
                    if (answer == SmtpAnswer.HangUpAfterContent)
                    {
                        return;
                    }

                    await Say(answer == SmtpAnswer.Busy ? "451 4.3.0 try again" : "250 2.0.0 queued as FAKE");
                    if (answer == SmtpAnswer.AcceptAndHangUp)
                    {
                        return;
                    }

                    break;
                case "QUIT":
                    await Say("221 bye");
                    return;
                default:
                    await Say("250 ok");
                    break;
            }
        }
    }

    private void InterlockedMax(int value)
    {
        int seen;
        while (value > (seen = _mostOpen) && Interlocked.CompareExchange(ref _mostOpen, value, seen) != seen)
        {
        }
    }

    public void Dispose() => _listener.Stop();
}
