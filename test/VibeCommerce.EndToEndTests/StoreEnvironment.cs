using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Text.Json.Nodes;
using System.Threading.Tasks;
using Microsoft.Playwright;
using Npgsql;
using Testcontainers.PostgreSql;
using Xunit;

namespace VibeCommerce.EndToEndTests;

/// <summary>
/// A whole store for the tests: a fresh database, migrated and filled with sample data through the admin API, the storefront and
/// the back office API as processes of their own, and the built admin app in front of that API like on a server.
/// </summary>
public sealed class StoreEnvironment : IAsyncLifetime
{
    public const string AdminEmail = "admin@vibecommerce.com";
    private const string AdminPassword = "1qazZAQ!";
    public const string Password = "Support123";

#if DEBUG
    private const string BuildConfiguration = "Debug";
#else
    private const string BuildConfiguration = "Release";
#endif

    private readonly PostgreSqlContainer _postgres = new PostgreSqlBuilder("postgres:17-alpine").WithDatabase("vibe_e2e").Build();
    private readonly string _data = Directory.CreateTempSubdirectory("vibe-e2e-").FullName;
    private readonly List<Process> _processes = [];
    private readonly StringBuilder _log = new();
    private readonly ConcurrentDictionary<string, Task<Session>> _staff = [];
    private IPlaywright _playwright;

    public string ShopUrl { get; } = $"https://localhost:{FreePort()}";

    public string ApiUrl { get; } = $"https://localhost:{FreePort()}";

    public string AdminUrl { get; } = $"http://127.0.0.1:{FreePort()}";

    public IBrowser Browser { get; private set; }

    /// <summary>The store owner, signed in to the back office.</summary>
    public Session Owner { get; private set; }

    public static string Root { get; } = FindRoot();

    /// <summary>Everything the hosts wrote to their logs so far.</summary>
    public string Log
    {
        get
        {
            lock (_log)
            {
                return _log.ToString();
            }
        }
    }

    public async Task InitializeAsync()
    {
        try
        {
            await Start();
        }
        catch
        {
            // xUnit does not dispose a fixture that could not start.
            await DisposeAsync();
            throw;
        }
    }

    private async Task Start()
    {
        var admin = Path.Combine(Root, "src", "BackOfficeWeb");
        if (!File.Exists(Path.Combine(admin, "dist", "index.html")))
        {
            throw new InvalidOperationException("The admin app is not built: run `npm ci && npm run build` in src/BackOfficeWeb first.");
        }

        await _postgres.StartAsync();
        var certificate = CreateCertificate();
        var settings = new Dictionary<string, string>
        {
            // Development: static files of the modules are served from their projects, and the seeded administrator may sign in.
            // These variables win over the user secrets, so the developer's database is never touched.
            ["ASPNETCORE_ENVIRONMENT"] = "Development",
            ["DOTNET_ENVIRONMENT"] = "Development",
            ["ConnectionStrings__DefaultConnection"] = _postgres.GetConnectionString(),
            ["Storage__LocalPath"] = Path.Combine(_data, "user-content"),
            ["DataProtection__SharedKeysPath"] = Path.Combine(_data, "keys", "shared"),
            ["FrontStore__BaseUrl"] = ShopUrl,
            ["BackOffice__BaseUrl"] = AdminUrl,
            ["ASPNETCORE_Kestrel__Certificates__Default__Path"] = certificate.Path,
            ["ASPNETCORE_Kestrel__Certificates__Default__Password"] = certificate.Password
        };

        var migrator = Run("migrations", Path.Combine("src", "Core", "VibeCommerce.Migrations"), "VibeCommerce.Migrations", settings);
        await migrator.WaitForExitAsync();
        Assert.True(migrator.ExitCode == 0, "The migrator failed:\n" + Log);

        Host("shop", ShopUrl, Path.Combine("src", "FrontStoreWeb", "VibeCommerce.FrontStoreWeb"), "VibeCommerce.FrontStoreWeb", settings);
        // One after the other: on a first start both write the placeholder image to the shared folder.
        await Answers(ShopUrl);
        Host("api", ApiUrl, Path.Combine("src", "BackOfficeApi", "VibeCommerce.BackOfficeApi"), "VibeCommerce.BackOfficeApi", settings);
        var port = new Uri(AdminUrl).Port.ToString();
        // Without the lock: it would refuse to run beside a preview of the developer or of another test run. This one only reads dist.
        Launch("admin", "node", [Path.Combine("node_modules", "vite", "bin", "vite.js"), "preview", "--host", "127.0.0.1", "--port", port, "--strictPort", "--bypass-lock"], admin,
            new() { ["VIBE_BACKEND"] = ApiUrl });
        await Task.WhenAll(Answers(ApiUrl), Answers(AdminUrl));

        Owner = await SignIn(AdminEmail, AdminPassword);
        foreach (var language in (await Owner.Get("/api/languages")).Body.AsArray())
        {
            (await Owner.Send(HttpMethod.Put, $"/api/languages/{language["id"]}", new { name = (string)language["name"], isEnabled = true })).Ok();
        }

        await LoadSampleData();
        (await Owner.Post("/api/setup/complete")).Ok();
        await Set(("Chat.Enabled", "true"), ("Chat.MessagesPerMinute", "1000"), ("Chat.NewConversationsPerMinute", "1000"));

        // The pay page of the others loads scripts of their companies.
        foreach (var gateway in (await Owner.Get("/api/payments-providers")).Ok().AsArray().Select(x => (string)x["id"]).Where(x => x != "CoD"))
        {
            (await Owner.Post($"/api/payments-providers/{gateway}/disable")).Ok();
        }

        _playwright = await Playwright.CreateAsync();
        var channel = Environment.GetEnvironmentVariable("E2E_BROWSER_CHANNEL");
        Browser = await _playwright.Chromium.LaunchAsync(new() { Channel = string.IsNullOrEmpty(channel) ? null : channel });
    }

    public async Task DisposeAsync()
    {
        if (Browser != null)
        {
            await Browser.DisposeAsync();
        }

        _playwright?.Dispose();
        foreach (var process in _processes.Where(x => !x.HasExited))
        {
            process.Kill(entireProcessTree: true);
            await process.WaitForExitAsync();
        }

        await _postgres.DisposeAsync();
        Directory.Delete(_data, recursive: true);
    }

    public async Task LoadSampleData() => (await Owner.Post("/api/sample-data/reset", new { industry = "GreenStore" })).Ok();

    /// <summary>Changes store settings in the admin; both hosts take them over by notification.</summary>
    public async Task Set(params (string Key, string Value)[] settings) =>
        (await Owner.Send(HttpMethod.Put, "/api/appsettings", settings.Select(x => new { key = x.Key, value = x.Value }))).Ok();

    /// <summary>The switch of the store, until both hosts know.</summary>
    public async Task TurnChat(bool on)
    {
        await Set(("Chat.Enabled", on ? "true" : "false"));
        foreach (var (session, path) in new[] { (NewShopper(), "/api/chat/summary"), (Owner, "/api/chat/agents") })
        {
            for (var until = DateTime.UtcNow.AddSeconds(10); (await session.Get(path)).Code == "chat-disabled" == on; await Task.Delay(50))
            {
                Assert.True(DateTime.UtcNow < until, "A host did not take over the setting.");
            }
        }
    }

    public Session NewShopper() => new(ShopUrl);

    public async Task<Session> SignIn(string email, string password = Password)
    {
        var session = new Session(ApiUrl) { Name = email };
        (await session.Post("/api/account/login", new { email, password })).Ok();
        return session;
    }

    /// <summary>A staff member with these permissions, made once per name and signed in.</summary>
    public Task<Session> Staff(string name, params string[] permissions) => _staff.GetOrAdd(name, async _ =>
    {
        var role = (await Owner.Post("/api/roles", new { name = "Role of " + name, permissions })).Ok();
        var roleId = role?["id"] is { } id ? (long)id : (long)(await Owner.Get("/api/roles/staff")).Body.AsArray().Single(x => (string)x["name"] == "Role of " + name)["id"];
        var email = $"{name.ToLowerInvariant()}@example.test";
        (await Owner.Post("/api/staff", new { fullName = name, email, password = Password, roleIds = new[] { roleId } })).Ok();
        var session = await SignIn(email);
        session.Name = name;
        session.RoleId = roleId;
        session.UserId = await Scalar<long>("select \"Id\" from t_vibecommerce_core_users where \"Email\" = $1", email);
        return session;
    });

    public Task<Session> Agent(string name) => Staff(name, "support.view", "support.handle", "customers.view", "orders.view");

    public async Task<T> Scalar<T>(string sql, params object[] values)
    {
        await using var connection = new NpgsqlConnection(_postgres.GetConnectionString());
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand(sql, connection);
        foreach (var value in values)
        {
            command.Parameters.Add(new NpgsqlParameter { Value = value });
        }

        return (T)await command.ExecuteScalarAsync();
    }

    // ---------- Processes ----------
    private void Host(string name, string url, string project, string assembly, Dictionary<string, string> settings) =>
        Run(name, project, assembly, new(settings) { ["ASPNETCORE_URLS"] = url, ["DataProtection__KeysPath"] = Path.Combine(_data, "keys", name) });

    private Process Run(string name, string project, string assembly, Dictionary<string, string> settings)
    {
        var folder = Path.Combine(Root, project);
        return Launch(name, "dotnet", [Path.Combine(folder, "bin", BuildConfiguration, "net11.0", assembly + ".dll")], folder, settings);
    }

    private Process Launch(string name, string program, string[] arguments, string folder, Dictionary<string, string> settings)
    {
        var start = new ProcessStartInfo(program, arguments) { WorkingDirectory = folder, RedirectStandardOutput = true, RedirectStandardError = true };
        foreach (var (key, value) in settings)
        {
            start.Environment[key] = value;
        }

        var process = new Process { StartInfo = start };
        DataReceivedEventHandler write = (_, e) =>
        {
            lock (_log)
            {
                _log.Append(name).Append(" | ").AppendLine(e.Data);
            }
        };
        process.OutputDataReceived += write;
        process.ErrorDataReceived += write;
        process.Start();
        process.BeginOutputReadLine();
        process.BeginErrorReadLine();
        _processes.Add(process);
        return process;
    }

    private async Task Answers(string url)
    {
        using var client = new HttpClient(Session.Handler());
        for (var until = DateTime.UtcNow.AddMinutes(2); ; await Task.Delay(300))
        {
            try
            {
                using var _ = await client.GetAsync(url);
                return;
            }
            catch (HttpRequestException) when (DateTime.UtcNow < until && !_processes.Skip(1).Any(x => x.HasExited))
            {
            }
            catch (HttpRequestException e)
            {
                throw new InvalidOperationException($"{url} does not answer:\n{Log}", e);
            }
        }
    }

    private static int FreePort()
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        return ((IPEndPoint)listener.LocalEndpoint).Port;
    }

    /// <summary>For localhost, made for this run: nothing has to be installed or trusted.</summary>
    private (string Path, string Password) CreateCertificate()
    {
        using var key = RSA.Create(2048);
        var request = new CertificateRequest("CN=localhost", key, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
        var names = new SubjectAlternativeNameBuilder();
        names.AddDnsName("localhost");
        request.CertificateExtensions.Add(names.Build());
        using var certificate = request.CreateSelfSigned(DateTimeOffset.UtcNow.AddDays(-1), DateTimeOffset.UtcNow.AddDays(2));
        var (path, password) = (Path.Combine(_data, "localhost.pfx"), Guid.NewGuid().ToString("N"));
        File.WriteAllBytes(path, certificate.Export(X509ContentType.Pfx, password));
        return (path, password);
    }

    private static string FindRoot()
    {
        var folder = new DirectoryInfo(AppContext.BaseDirectory);
        while (!File.Exists(Path.Combine(folder.FullName, "VibeCommerce.sln")))
        {
            folder = folder.Parent ?? throw new InvalidOperationException("VibeCommerce.sln was not found above the tests.");
        }

        return folder.FullName;
    }
}

[CollectionDefinition(Name)]
public class StoreCollection : ICollectionFixture<StoreEnvironment>
{
    public const string Name = "store";
}
