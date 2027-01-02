using System;
using System.Collections.Generic;
using System.IO;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using VibeCommerce.Hosting;
using VibeCommerce.Infrastructure.Modules;
using VibeCommerce.Module.Core.Models;
using Xunit;

namespace VibeCommerce.IntegrationTests.Emails;

/// <summary>
/// M18: codes made in the back office host work on the storefront hosts. Two hosts cannot run in one process, so each is
/// its own service provider with the registrations of <c>AddVibeCommerce</c> and its own key folder, like on the server.
/// </summary>
[Collection(PosCollection.Name)]
public sealed class SharedTokenTests(PosApiFactory factory) : IDisposable
{
    private readonly PosApiFactory _factory = factory;
    private readonly string _keys = Path.Combine(Path.GetTempPath(), "vibe-keys-" + Guid.NewGuid().ToString("N"));

    [Theory]
    [InlineData(AccountType.Vendor, ModuleKind.FrontStoreWeb)]
    [InlineData(AccountType.Vendor, ModuleKind.FrontStoreApi)]
    [InlineData(AccountType.Shipper, ModuleKind.FrontStoreWeb)]
    [InlineData(AccountType.Shipper, ModuleKind.FrontStoreApi)]
    [InlineData(AccountType.Customer, ModuleKind.FrontStoreWeb)]
    [InlineData(AccountType.Customer, ModuleKind.FrontStoreApi)]
    public async Task A_code_of_the_back_office_sets_the_password_on_a_storefront_host(AccountType type, ModuleKind storefront)
    {
        var userId = await Account(type);
        await using var backOffice = Host(ModuleKind.BackOfficeApi);
        await using var shop = Host(storefront);

        var code = await Code(backOffice, userId);

        Assert.True((await Reset(shop, userId, code)).Succeeded);
        // Single use: the new password renews the security stamp.
        Assert.False((await Reset(shop, userId, code)).Succeeded);
    }

    [Fact]
    public async Task A_code_of_the_store_api_works_on_the_shop()
    {
        var userId = await Account(AccountType.Customer);
        await using var api = Host(ModuleKind.FrontStoreApi);
        await using var shop = Host(ModuleKind.FrontStoreWeb);

        Assert.True((await Reset(shop, userId, await Code(api, userId))).Succeeded);
    }

    [Fact]
    public async Task Hosts_starting_together_agree_on_the_first_key()
    {
        var userId = await Account(AccountType.Customer);
        var hosts = await Task.WhenAll(
            Task.Run(() => Host(ModuleKind.BackOfficeApi)), Task.Run(() => Host(ModuleKind.FrontStoreWeb)),
            Task.Run(() => Host(ModuleKind.FrontStoreApi)), Task.Run(() => Host(ModuleKind.FrontStorePosApi)));

        Assert.Single(Directory.GetFiles(Path.Combine(_keys, "shared"), "key-*.xml"));
        Assert.True((await Reset(hosts[1], userId, await Code(hosts[0], userId))).Succeeded);
        foreach (var host in hosts)
        {
            await host.DisposeAsync();
        }
    }

    [Fact]
    public void Production_refuses_to_start_without_the_shared_keys()
    {
        var error = Assert.Throws<InvalidOperationException>(() => Host(ModuleKind.FrontStoreWeb, shared: false));
        Assert.Contains("DataProtection__SharedKeysPath", error.Message);
    }

    private ServiceProvider Host(ModuleKind kind, bool shared = true)
    {
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string>
        {
            ["ConnectionStrings:DefaultConnection"] = _factory.ConnectionString,
            ["DataProtection:KeysPath"] = Path.Combine(_keys, kind.ToString()),
            ["DataProtection:SharedKeysPath"] = shared ? Path.Combine(_keys, "shared") : null
        }).Build();
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddSingleton<IConfiguration>(configuration);
        services.AddVibeDataStore(configuration);
        services.AddSimplIdentity();
        services.AddVibeDataProtection(configuration, new ProductionEnvironment(), kind);
        return services.BuildServiceProvider();
    }

    private async Task<long> Account(AccountType type)
    {
        long id = 0;
        await _factory.InScope(async services =>
        {
            var db = _factory.NewDbContext(services);
            var user = await TestData.Customer(db);
            user.AccountType = type;
            user.IsActive = true;
            await db.SaveChangesAsync();
            id = user.Id;
        });
        return id;
    }

    private static async Task<string> Code(ServiceProvider host, long userId)
    {
        using var scope = host.CreateScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<User>>();
        return await users.GeneratePasswordResetTokenAsync(await users.FindByIdAsync(userId.ToString()));
    }

    private static async Task<IdentityResult> Reset(ServiceProvider host, long userId, string code)
    {
        using var scope = host.CreateScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<User>>();
        return await users.ResetPasswordAsync(await users.FindByIdAsync(userId.ToString()), code, "Moi12345");
    }

    public void Dispose()
    {
        if (Directory.Exists(_keys))
        {
            Directory.Delete(_keys, recursive: true);
        }
    }

    private sealed class ProductionEnvironment : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = Environments.Production;
        public string ApplicationName { get; set; } = "test";
        public string ContentRootPath { get; set; } = Path.GetTempPath();
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }
}
