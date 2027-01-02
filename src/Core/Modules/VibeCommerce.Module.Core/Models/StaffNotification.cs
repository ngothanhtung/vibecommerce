using System;
using System.ComponentModel.DataAnnotations;
using VibeCommerce.Infrastructure.Models;

namespace VibeCommerce.Module.Core.Models;

/// <summary>
/// Something staff should look at (the bell of the back office). One row for everybody: who sees it depends on the
/// permission of its <see cref="Kind"/> (<see cref="Services.StaffNotificationKinds"/>), who has seen it on
/// <see cref="StaffNotificationState"/>. Rows are deleted after 90 days.
/// </summary>
public class StaffNotification : EntityBase
{
    [Required]
    [StringLength(50)]
    public string Kind { get; set; }

    /// <summary>The order, return request, shipment or product it is about.</summary>
    public long EntityId { get; set; }

    /// <summary>JSON of what the line shows (names, amounts); the admin app words it in its own language.</summary>
    public string Data { get; set; }

    public DateTimeOffset CreatedOn { get; set; } = DateTimeOffset.UtcNow;
}

/// <summary>The newest notification a staff member has seen.</summary>
public class StaffNotificationState : EntityBase
{
    public long UserId { get; set; }

    public long LastSeenId { get; set; }
}
