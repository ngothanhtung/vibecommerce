using VibeCommerce.Infrastructure.Events;

namespace VibeCommerce.Module.Core.Events;

/// <summary>
/// What a staff member may do in the back office changed, or their sessions ended: account disabled or deleted, other roles,
/// other permissions of a role, signed out everywhere. Published after it is saved, for what keeps going without a new
/// request (open connections, work assigned to them).
/// </summary>
public class StaffAccessChanged : IDomainEvent
{
    /// <summary>The account; null = possibly everybody (a role, a store-wide rule).</summary>
    public long? UserId { get; set; }
}
