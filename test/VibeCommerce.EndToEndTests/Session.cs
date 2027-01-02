using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Json;
using System.Net.WebSockets;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Playwright;
using Xunit;
using Cookie = Microsoft.Playwright.Cookie;

namespace VibeCommerce.EndToEndTests;

/// <summary>An answer of a host; <see cref="Body"/> is null when it is not JSON.</summary>
public sealed record Answer(HttpStatusCode Status, JsonNode Body, string Text)
{
    public string Code => Body is JsonObject x ? (string)x["code"] : null;

    public JsonNode Ok()
    {
        Assert.True((int)Status is >= 200 and < 300, $"{(int)Status}: {Text}");
        return Body;
    }
}

/// <summary>Somebody with cookies of their own at one host, without a browser.</summary>
public sealed partial class Session(string url)
{
    private readonly CookieContainer _cookies = new();
    private HttpClient _client;
    private string _pageToken;

    public string Name { get; set; }

    public long UserId { get; set; }

    public long RoleId { get; set; }

    /// <summary>Sent with every request, for example an API key.</summary>
    public Dictionary<string, string> Headers { get; } = [];

    internal static HttpClientHandler Handler(CookieContainer cookies = null) => new()
    {
        CookieContainer = cookies ?? new(),
        AllowAutoRedirect = false,
        ServerCertificateCustomValidationCallback = HttpClientHandler.DangerousAcceptAnyServerCertificateValidator
    };

    private HttpClient Client => _client ??= new(Handler(_cookies)) { BaseAddress = new(url) };

    public Task<Answer> Get(string path) => Send(HttpMethod.Get, path);

    public Task<Answer> Post(string path, object body = null) => Send(HttpMethod.Post, path, body ?? new { });

    public async Task<Answer> Send(HttpMethod method, string path, object body = null)
    {
        using var request = new HttpRequestMessage(method, path) { Content = body == null ? null : JsonContent.Create(body) };
        if (method != HttpMethod.Get && await Token() is { } token)
        {
            request.Headers.Add("X-XSRF-Token", token);
        }

        return await Send(request);
    }

    private async Task<Answer> Send(HttpRequestMessage request)
    {
        foreach (var (name, value) in Headers)
        {
            request.Headers.TryAddWithoutValidation(name, value);
        }

        using var response = await Client.SendAsync(request);
        var text = await response.Content.ReadAsStringAsync();
        JsonNode json = null;
        try
        {
            json = JsonNode.Parse(text);
        }
        catch (JsonException)
        {
            // A page, or nothing.
        }

        return new(response.StatusCode, json, text);
    }

    /// <summary>The back office gives the antiforgery token as a cookie, the shop in its pages to whoever is signed in.</summary>
    private async Task<string> Token()
    {
        if (_pageToken != null)
        {
            return _pageToken;
        }

        using var _ = await Client.GetAsync("/api/account/antiforgery");
        return _cookies.GetCookies(new Uri(url))["XSRF-TOKEN"]?.Value is { } token ? Uri.UnescapeDataString(token) : null;
    }

    /// <summary>Signs in with the form of the shop ("/login") or of a portal ("/vendor/login").</summary>
    public async Task<Session> SignInAt(string page, string email, string password)
    {
        var token = PageToken().Match((await Get(page)).Text).Groups[1].Value;
        using var form = new HttpRequestMessage(HttpMethod.Post, page)
        {
            Content = new FormUrlEncodedContent([new("Email", email), new("Password", password), new("__RequestVerificationToken", token)])
        };
        Assert.Equal(HttpStatusCode.Redirect, (await Send(form)).Status);
        // The token belongs to the account.
        _pageToken = PageToken().Match((await Get(page == "/login" ? "/user" : page.Replace("/login", ""))).Text).Groups[1].Value;
        return this;
    }

    [GeneratedRegex("name=\"__RequestVerificationToken\" type=\"hidden\" value=\"([^\"]+)\"")]
    private static partial Regex PageToken();

    /// <summary>The same person in a browser.</summary>
    public IEnumerable<Cookie> CookiesAt(string site) =>
        _cookies.GetCookies(new Uri(url)).Select(x => new Cookie { Name = x.Name, Value = x.Value, Domain = new Uri(site).Host, Path = "/" });

    /// <summary>The live connection to /api/chat/hub, opened from a page of <paramref name="origin"/> (this host unless given).</summary>
    public async Task<HubConnection> Connect(string origin = null)
    {
        var hub = new HubConnectionBuilder()
            .WithUrl(url + "/api/chat/hub", options =>
            {
                options.Transports = HttpTransportType.WebSockets;
                options.SkipNegotiation = true;
                options.Cookies = _cookies;
                options.Headers["Origin"] = origin ?? url;
                foreach (var (name, value) in Headers)
                {
                    options.Headers[name] = value;
                }

                options.WebSocketConfiguration = socket => socket.RemoteCertificateValidationCallback = (_, _, _, _) => true;
            })
            .Build();
        try
        {
            await hub.StartAsync();
            return hub;
        }
        catch
        {
            await hub.DisposeAsync();
            throw;
        }
    }

    /// <summary>The status the hub answers with instead of opening the connection.</summary>
    public async Task<HttpStatusCode> RefusedBy(string origin = null)
    {
        try
        {
            await using var _ = await Connect(origin);
            return HttpStatusCode.SwitchingProtocols;
        }
        catch (WebSocketException e)
        {
            return Enum.Parse<HttpStatusCode>(StatusInMessage().Match(e.Message).Groups[1].Value);
        }
    }

    [GeneratedRegex("status code '(\\d+)'")]
    private static partial Regex StatusInMessage();

    // ---------- Live chat ----------
    public static object Text(string text, Guid? id = null) => new { clientMessageId = id ?? Guid.NewGuid(), type = 1, text };

    public async Task<long> StartChat(string text) =>
        (long)(await Post("/api/chat/conversations", new { clientRequestId = Guid.NewGuid(), firstMessage = Text(text) })).Ok()["conversation"]["id"];

    public async Task<JsonNode> Say(long conversation, string text) => (await Post($"/api/chat/conversations/{conversation}/messages", Text(text))).Ok();

    public async Task Claim(long conversation)
    {
        var waiting = (await Get("/api/chat/conversations?scope=waiting&limit=100")).Ok()["items"].AsArray().Single(x => (long)x["id"] == conversation);
        (await Post($"/api/chat/conversations/{conversation}/claim", new { expectedVersion = (int)waiting["version"] })).Ok();
    }
}
