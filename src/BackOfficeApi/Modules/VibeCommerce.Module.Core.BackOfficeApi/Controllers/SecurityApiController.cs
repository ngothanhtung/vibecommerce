using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Infrastructure.Web.SmartTable;
using VibeCommerce.Module.Core.BackOffice.Security;
using VibeCommerce.Module.Core.BackOffice.Services;
using VibeCommerce.Module.Core.Services;

namespace VibeCommerce.Module.Core.BackOfficeApi.Controllers;

/// <summary>Security settings of the back office (staff page).</summary>
[Area("Core")]
[RequirePermission(Permissions.StaffView)]
[NoApiKeys]
[Route("api/security/settings")]
public class SecurityApiController(ISecurityAdminService securityService) : Controller
{
    private readonly ISecurityAdminService _securityService = securityService;

    /// <summary>Gets the security settings of the back office.</summary>
    [HttpGet]
    [ProducesResponseType<SecuritySettings>(StatusCodes.Status200OK)]
    public IActionResult Get() => Json(_securityService.GetSettings());

    /// <summary>Saves the security settings of the back office.</summary>
    [RequirePermission(Permissions.StaffManage)]
    [HttpPut]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Put([FromBody] SecuritySettings model) => this.ToActionResult(await _securityService.SaveSettings(model), NoContent);
}

/// <summary>Audit log: sign-ins and changes made in the back office.</summary>
[Area("Core")]
[RequirePermission(Permissions.AuditLogView)]
[Route("api/audit-logs")]
public class AuditLogApiController(ISecurityAdminService securityService) : Controller
{
    private readonly ISecurityAdminService _securityService = securityService;

    /// <summary>A page of audit log entries, filtered and sorted.</summary>
    [HttpPost("grid")]
    [ProducesResponseType<SmartTableResult<BackOffice.ViewModels.AuditLogItem>>(StatusCodes.Status200OK)]
    public IActionResult Grid([FromBody] SmartTableParam param) => Json(_securityService.GetAuditLog(param));
}
