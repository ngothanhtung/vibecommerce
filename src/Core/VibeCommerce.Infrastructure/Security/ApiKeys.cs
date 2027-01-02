using System;
using System.Security.Claims;

namespace VibeCommerce.Infrastructure.Security;

/// <summary>
/// API keys of the back office: other software (accounting, ERP) calls the admin API with <c>Authorization: Bearer vbk_…</c>
/// on behalf of the staff member who made the key, within the permissions given to it.
/// </summary>
public static class ApiKeys
{
    public const string Scheme = "ApiKey";

    /// <summary>Every key starts with this, so it is told apart from other tokens (and found by secret scanners).</summary>
    public const string Prefix = "vbk_";

    /// <summary>Claim holding the id of the key a request was signed in with.</summary>
    public const string IdClaim = "vibe:api-key";

    public const string NameClaim = "vibe:api-key-name";

    /// <summary>One claim per permission the key has now; the roles of its owner are not in the identity.</summary>
    public const string PermissionClaim = "vibe:api-key-permission";

    /// <summary>The request is signed in with an API key, not by a person.</summary>
    public static bool IsApiKey(this ClaimsPrincipal user) => user?.HasClaim(x => x.Type == IdClaim) == true;
}

/// <summary>Only for people: requests with an API key are refused (accounts, staff, roles, security, the keys themselves).</summary>
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method)]
public sealed class NoApiKeysAttribute : Attribute;
