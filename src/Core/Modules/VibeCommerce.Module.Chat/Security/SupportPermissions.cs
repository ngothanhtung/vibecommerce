using System.Collections.Generic;
using VibeCommerce.Infrastructure.Security;

namespace VibeCommerce.Module.Chat.Security;

/// <summary>
/// Live chat permissions. Given to no role but the administrator's. <see cref="Manage"/> includes <see cref="View"/>, not
/// <see cref="Handle"/>: somebody who manages and answers needs both.
/// </summary>
public static class SupportPermissions
{
    /// <summary>The list of waiting conversations (number, time, status), never what was written.</summary>
    public const string View = "support.view";

    /// <summary>Take waiting conversations, and read, answer and hand over the ones assigned to oneself.</summary>
    public const string Handle = "support.handle";

    /// <summary>Read every conversation, assign, transfer and reopen them.</summary>
    public const string Manage = "support.manage";
}

public class SupportPermissionProvider : IPermissionProvider
{
    public IEnumerable<PermissionDefinition> Permissions { get; } =
    [
        new(SupportPermissions.View, "Customer support", "See how many customers are waiting in live chat"),
        new(SupportPermissions.Handle, "Customer support", "Take live chats and answer customers"),
        new(SupportPermissions.Manage, "Customer support", "Read every live chat, assign, transfer and reopen them")
    ];
}
