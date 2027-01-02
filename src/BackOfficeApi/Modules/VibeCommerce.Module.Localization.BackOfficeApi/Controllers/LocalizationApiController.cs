using System.Collections.Generic;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Web.SmartTable;
using VibeCommerce.Module.Localization.BackOffice.Services;
using VibeCommerce.Module.Localization.BackOffice.ViewModels;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.BackOffice.Security;

namespace VibeCommerce.Module.Localization.BackOfficeApi.Controllers;

[Area("Localization")]
[Authorize]
[Route("api/localization")]
public class LocalizationApiController(IUiStringAdminService uiStringService, ILanguageAdminService languageService) : Controller
{
    private readonly IUiStringAdminService _uiStringService = uiStringService;
    private readonly ILanguageAdminService _languageService = languageService;

    /// <summary>Interface texts in the language of the request.</summary>
    [HttpGet("get-translation")]
    [ProducesResponseType<IDictionary<string, string>>(StatusCodes.Status200OK)]
    public IActionResult GetTranslation() => Json(_uiStringService.GetCurrentStrings());

    /// <summary>Languages content can be translated into: all but the default one (entity content is written in it).</summary>
    [HttpGet("get-cultures")]
    [ProducesResponseType<IList<CultureItem>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> GetCultures() => Ok(await _languageService.GetTranslationCultures());

    /// <summary>A page of the interface texts with their translation in a language.</summary>
    [HttpPost("resources/grid")]
    [ProducesResponseType<SmartTableResult<ResourceItemVm>>(StatusCodes.Status200OK)]
    public IActionResult GetResourcesGrid(string cultureId, [FromBody] SmartTableParam param) => Json(_uiStringService.GetGrid(cultureId, param));

    /// <summary>Saves translations of interface texts in a language.</summary>
    [RequirePermission(Permissions.LocalizationManage)]
    [HttpPost("update-resources")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> UpdateResource(string cultureId, [FromBody] IList<ResourceItemVm> model)
    {
        await _uiStringService.Save(cultureId, model);
        return Accepted();
    }
}
