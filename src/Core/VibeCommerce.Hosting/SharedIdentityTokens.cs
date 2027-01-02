using System;
using System.IO;
using System.Threading;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using VibeCommerce.Infrastructure.Modules;
using VibeCommerce.Module.Core.Models;

namespace VibeCommerce.Hosting;

/// <summary>
/// Keys of the codes that travel between hosts (invitations and password resets: made in the back office host, used on the
/// storefront hosts). Cookies and bearer tokens keep the key ring of their own host.
/// </summary>
public sealed class SharedTokenKeys(IDataProtectionProvider provider)
{
    public IDataProtectionProvider Provider { get; } = provider;
}

/// <summary>Identity's default token provider on the shared key ring.</summary>
public class SharedTokenProvider(
    SharedTokenKeys keys,
    IOptions<DataProtectionTokenProviderOptions> options,
    ILogger<DataProtectorTokenProvider<User>> logger) : DataProtectorTokenProvider<User>(keys.Provider, options, logger);

public static class SharedIdentityTokens
{
    public const string PathSetting = "DataProtection:SharedKeysPath";

    /// <summary>Same name in every host: a code can only be read by an application with the same name and the same keys.</summary>
    private const string ApplicationName = "VibeCommerce.Shared";

    /// <summary>The host's own key ring (<c>DataProtection:KeysPath</c>) and the one shared by every host (<c>DataProtection:SharedKeysPath</c>).</summary>
    public static IServiceCollection AddVibeDataProtection(this IServiceCollection services, IConfiguration configuration, IHostEnvironment environment, ModuleKind hostKind)
    {
        var dataProtection = services.AddDataProtection().SetApplicationName($"VibeCommerce.{hostKind}");
        var keysPath = ResolvePath(environment, configuration["DataProtection:KeysPath"]);
        if (keysPath != null)
        {
            dataProtection.PersistKeysToFileSystem(new DirectoryInfo(keysPath));
        }

        var sharedPath = ResolvePath(environment, configuration[PathSetting]);
        if (sharedPath == null && environment.IsProduction())
        {
            throw new InvalidOperationException(
                $"{PathSetting} is not set. Every host needs the same folder (for example /var/lib/vibecommerce/keys/shared, "
                + "environment variable DataProtection__SharedKeysPath), or invitation and password reset links sent by one host do not work on another.");
        }

        if (sharedPath == null)
        {
            // Tests and tools with a single host: its own keys do.
            services.AddSingleton(provider => new SharedTokenKeys(provider.GetRequiredService<IDataProtectionProvider>()));
        }
        else
        {
            services.AddSingleton(new SharedTokenKeys(OpenSharedKeys(sharedPath)));
        }

        return services;
    }

    public static string ResolvePath(IHostEnvironment environment, string configured) =>
        string.IsNullOrWhiteSpace(configured)
            ? null
            : Path.GetFullPath(Path.IsPathRooted(configured) ? configured : Path.Combine(environment.ContentRootPath, configured));

    private static IDataProtectionProvider OpenSharedKeys(string path)
    {
        var directory = Directory.CreateDirectory(path);
        var provider = DataProtectionProvider.Create(directory, builder => builder.SetApplicationName(ApplicationName));

        // The hosts start together after a deploy: one at a time makes (or finds) the first key, otherwise each would make
        // its own and not know the others' until its key ring is read again.
        using (Lock(Path.Combine(path, ".lock")))
        {
            provider.CreateProtector("startup").Protect([]);
        }

        return provider;
    }

    private static FileStream Lock(string file)
    {
        for (var attempt = 0; ; attempt++)
        {
            try
            {
                return new FileStream(file, FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None);
            }
            catch (IOException) when (attempt < 100)
            {
                Thread.Sleep(100);
            }
        }
    }
}
