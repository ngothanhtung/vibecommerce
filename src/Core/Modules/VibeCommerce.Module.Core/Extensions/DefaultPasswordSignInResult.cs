using Microsoft.AspNetCore.Identity;

namespace VibeCommerce.Module.Core.Extensions;

/// <summary>The password was right but it is the public one of a new installation, refused outside Development.</summary>
public sealed class DefaultPasswordSignInResult : SignInResult
{
    public DefaultPasswordSignInResult()
    {
        IsNotAllowed = true;
    }
}
