using System;
using System.Linq;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Encodings.Web;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Core.Security;

namespace VibeCommerce.Module.Core.BackOffice.Security;

/// <summary>
/// Signs a request in with an API key (<see cref="ApiKeys"/>): as the staff member who made the key, with the permissions
/// of the key that they still hold, and without their roles. Nothing is cached, so deleting a key or disabling its owner
/// works at once.
/// </summary>
public sealed class ApiKeyAuthenticationHandler(IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder,
    VibeDbContext dbContext, IPermissionService permissions) : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    private static readonly TimeSpan UsedPrecision = TimeSpan.FromMinutes(1);

    private readonly VibeDbContext _dbContext = dbContext;
    private readonly IPermissionService _permissions = permissions;

    /// <summary>The API key of a request; null = none (another kind of token is not ours).</summary>
    public static string Key(HttpRequest request) =>
        request.Headers.Authorization.ToString() is var header && header.StartsWith("Bearer " + ApiKeys.Prefix, StringComparison.OrdinalIgnoreCase)
            ? header["Bearer ".Length..].Trim() : null;

    public static string Hash(string key) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(key)));

    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        if (Key(Request) is not { } text)
        {
            return AuthenticateResult.NoResult();
        }

        var hash = Hash(text);
        var now = DateTimeOffset.UtcNow;
        var key = await _dbContext.Set<ApiKey>().AsNoTracking()
            .Where(x => x.Hash == hash && (x.ExpiresOn == null || x.ExpiresOn > now))
            .Where(x => x.User.AccountType == AccountType.Staff && x.User.IsActive && !x.User.IsDeleted)
            .Select(x => new { x.Id, x.Name, x.Permissions, x.LastUsedOn, x.UserId, x.User.UserName, x.User.Email, Roles = x.User.Roles.Select(r => r.Role.NormalizedName).ToList() })
            .FirstOrDefaultAsync();
        if (key == null)
        {
            return AuthenticateResult.Fail("Unknown, expired or disabled API key.");
        }

        if (key.LastUsedOn == null || now - key.LastUsedOn > UsedPrecision)
        {
            var ip = Context.Connection.RemoteIpAddress?.ToString();
            await _dbContext.Set<ApiKey>().Where(x => x.Id == key.Id)
                .ExecuteUpdateAsync(s => s.SetProperty(x => x.LastUsedOn, now).SetProperty(x => x.LastUsedIp, ip));
        }

        var owner = await _permissions.GetGrantedForRoles(key.Roles);
        // The account type and permission claims are what the policies check; no role claim, so a key is never "the administrator".
        var identity = new ClaimsIdentity(
            [
                new Claim(ClaimTypes.NameIdentifier, key.UserId.ToString(System.Globalization.CultureInfo.InvariantCulture)),
                new Claim(ClaimTypes.Name, key.UserName),
                new Claim(ClaimTypes.Email, key.Email ?? ""),
                new Claim(AccountAudiences.ClaimType, AccountAudiences.Staff),
                new Claim(ApiKeys.IdClaim, key.Id.ToString(System.Globalization.CultureInfo.InvariantCulture)),
                new Claim(ApiKeys.NameClaim, key.Name),
                .. Effective(key.Permissions, owner).Select(x => new Claim(ApiKeys.PermissionClaim, x))
            ], ApiKeys.Scheme);
        return AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), ApiKeys.Scheme));
    }

    /// <summary>What a key may do now: its permissions that its owner still holds and keys may have.</summary>
    public static System.Collections.Generic.IEnumerable<string> Effective(System.Collections.Generic.IEnumerable<string> key, System.Collections.Generic.IReadOnlySet<string> owner) =>
        PermissionNames.Expand(key).Where(x => !NotForKeys(x) && PermissionNames.Satisfies(owner, x));

    /// <summary>Permissions over who may do what, the server and the keys themselves stay with people.</summary>
    public static bool NotForKeys(string permission) =>
        permission.StartsWith("staff.", StringComparison.Ordinal)
        || permission is Permissions.SystemSettingsManage or Permissions.SampleData or Permissions.IntegrationsManage;

    protected override Task HandleChallengeAsync(AuthenticationProperties properties) =>
        Answer(StatusCodes.Status401Unauthorized, "The API key is wrong, expired or deleted.", "api-key-invalid");

    protected override Task HandleForbiddenAsync(AuthenticationProperties properties) =>
        Answer(StatusCodes.Status403Forbidden, "The API key does not have this permission.", "api-key-permission");

    private Task Answer(int status, string error, string code)
    {
        Response.StatusCode = status;
        return Response.WriteAsJsonAsync(new { error, code });
    }
}
