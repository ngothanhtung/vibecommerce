using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;

namespace VibeCommerce.Module.Core.FrontStoreApi;

/// <summary>
/// A storefront that calls the API from its own server (Next.js) sends every shopper's requests from one IP, so they would
/// share one rate limit. Such a server proves itself with <c>X-Storefront-Key</c> (= <c>FrontStoreApi:StorefrontKey</c>) and
/// names the shopper's address in <c>X-Client-IP</c>, which then counts as the request's IP. Without the right key the
/// headers mean nothing.
/// </summary>
public class StorefrontServerMiddleware(RequestDelegate next, IConfiguration configuration)
{
    public const string KeyHeader = "X-Storefront-Key";
    public const string ClientIpHeader = "X-Client-IP";
    public const string KeySetting = "FrontStoreApi:StorefrontKey";

    private static readonly object SharedRequestItem = new();

    private readonly RequestDelegate _next = next;
    private readonly byte[] _keyHash = configuration[KeySetting] is { Length: > 0 } key ? Hash(key) : null;

    public Task InvokeAsync(HttpContext context)
    {
        var sent = context.Request.Headers[KeyHeader].ToString();
        if (_keyHash != null && sent.Length > 0 && CryptographicOperations.FixedTimeEquals(_keyHash, Hash(sent)))
        {
            if (IPAddress.TryParse(context.Request.Headers[ClientIpHeader].ToString(), out var clientIp))
            {
                context.Connection.RemoteIpAddress = clientIp;
            }
            else
            {
                context.Items[SharedRequestItem] = true;
            }
        }

        return _next(context);
    }

    /// <summary>A request the storefront server makes for all its visitors (cached catalog reads), not for one shopper.</summary>
    public static bool IsSharedRequest(HttpContext context) => context.Items.ContainsKey(SharedRequestItem);

    private static byte[] Hash(string value) => SHA256.HashData(Encoding.UTF8.GetBytes(value));
}
