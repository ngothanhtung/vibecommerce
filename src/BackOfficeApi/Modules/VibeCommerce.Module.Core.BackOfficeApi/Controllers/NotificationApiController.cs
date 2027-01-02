using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.BackOffice.Services;
using VibeCommerce.Module.Core.BackOfficeApi.Filters;

namespace VibeCommerce.Module.Core.BackOfficeApi.Controllers;

/// <summary>The bell: every staff member sees what their permissions allow (see <see cref="INotificationAdminService"/>).</summary>
[Area("Core")]
[Authorize]
[SkipAuditLog]
[NoApiKeys]
[Route("api/notifications")]
public class NotificationApiController(INotificationAdminService notificationService) : Controller
{
    private readonly INotificationAdminService _notificationService = notificationService;

    /// <summary>The newest notifications the staff member may see, and how many are unseen.</summary>
    [HttpGet]
    [ProducesResponseType<StaffNotificationList>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get() => Json(await _notificationService.GetLatest());

    /// <summary>Marks every notification up to this one as seen by the staff member.</summary>
    [HttpPost("{id:long}/seen")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Seen(long id)
    {
        await _notificationService.MarkSeen(id);
        return NoContent();
    }
}
