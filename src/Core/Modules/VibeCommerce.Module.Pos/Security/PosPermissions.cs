using System.Collections.Generic;
using VibeCommerce.Infrastructure.Security;

namespace VibeCommerce.Module.Pos.Security;

/// <summary>
/// Point-of-sale permissions. Declared by this Core module so the back office (role editor, POS admin pages) and the
/// cash register host see the same list.
/// </summary>
public static class PosPermissions
{
    /// <summary>Registers, devices, shifts and their reports (read).</summary>
    public const string View = "pos.view";

    /// <summary>Registers, device pairing and revoking, POS settings, closing someone else's shift.</summary>
    public const string Manage = "pos.manage";

    /// <summary>Sign in at a register, open and close one's own shift, sell.</summary>
    public const string Sell = "pos.sell";
}

public class PosPermissionProvider : IPermissionProvider
{
    public IEnumerable<PermissionDefinition> Permissions { get; } =
    [
        new(PosPermissions.View, "Point of sale", "View registers, shifts and shift reports"),
        new(PosPermissions.Manage, "Point of sale", "Add and edit registers, pair / revoke devices, POS settings, close other people's shifts"),
        new(PosPermissions.Sell, "Point of sale", "Sign in at a register, open / close their own shift and sell")
    ];
}
