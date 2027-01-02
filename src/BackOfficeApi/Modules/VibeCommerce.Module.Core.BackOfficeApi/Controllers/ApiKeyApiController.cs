using System.Collections.Generic;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Module.Core.BackOffice.Security;
using VibeCommerce.Module.Core.BackOffice.Services;
using VibeCommerce.Module.Core.BackOffice.ViewModels;

namespace VibeCommerce.Module.Core.BackOfficeApi.Controllers;

/// <summary>API keys other software calls this API with.</summary>
[Area("Core")]
[RequirePermission(Permissions.IntegrationsManage)]
[NoApiKeys]
[Route("api/api-keys")]
public class ApiKeyApiController(IApiKeyAdminService apiKeyService) : Controller
{
    private readonly IApiKeyAdminService _apiKeyService = apiKeyService;

    /// <summary>Lists the API keys of every staff member.</summary>
    [HttpGet]
    [ProducesResponseType<IList<ApiKeyItem>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get() => Json(await _apiKeyService.GetList());

    /// <summary>Permissions the signed-in staff member may give to a key, by group.</summary>
    [HttpGet("permissions")]
    [ProducesResponseType<IReadOnlyList<PermissionGroup>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Catalog() => Json(await _apiKeyService.GetPermissions());

    /// <summary>Creates an API key. The answer holds the key, which cannot be read again.</summary>
    [HttpPost]
    [ProducesResponseType<ApiKeyCreated>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Post([FromBody] ApiKeyForm model) =>
        ModelState.IsValid ? this.ToActionResult(await _apiKeyService.Create(model), Json) : BadRequest(ModelState);

    /// <summary>Changes the name, permissions or expiry of one's own key.</summary>
    [HttpPut("{id:long}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Put(long id, [FromBody] ApiKeyForm model) =>
        ModelState.IsValid ? this.ToActionResult(await _apiKeyService.Update(id, model), NoContent) : BadRequest(ModelState);

    /// <summary>Deletes an API key. It stops working at once.</summary>
    [HttpDelete("{id:long}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Delete(long id) => this.ToActionResult(await _apiKeyService.Delete(id), NoContent);
}
