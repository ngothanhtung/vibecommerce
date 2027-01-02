using System.Collections.Generic;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Module.Localization.BackOffice.Services;
using VibeCommerce.Module.Localization.BackOffice.ViewModels;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.BackOffice.Security;

namespace VibeCommerce.Module.Localization.BackOfficeApi.Controllers;

/// <summary>The store's languages and its default language (see <see cref="ILanguageAdminService"/>).</summary>
[Area("Localization")]
[Authorize]
[Route("api/languages")]
[ApiController]
public class LanguageApiController(ILanguageAdminService languageService) : ControllerBase
{
    private readonly ILanguageAdminService _languageService = languageService;

    /// <summary>Lists the languages of the store.</summary>
    [HttpGet]
    public Task<IList<LanguageVm>> List() => _languageService.GetLanguages();

    /// <summary>Languages that can still be added.</summary>
    [HttpGet("available")]
    public Task<IList<AvailableLanguage>> Available() => _languageService.GetAvailable();

    /// <summary>Adds a language.</summary>
    [RequirePermission(Permissions.LocalizationManage)]
    [HttpPost]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public async Task<IActionResult> Add(LanguageForm form) => this.ToActionResult(await _languageService.Add(form), Ok);

    /// <summary>Renames a language, or switches it on or off.</summary>
    [RequirePermission(Permissions.LocalizationManage)]
    [HttpPut("{id}")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public async Task<IActionResult> Update(string id, LanguageUpdate model) => this.ToActionResult(await _languageService.Update(id, model), Ok);

    /// <summary>Makes a language the default one of the store.</summary>
    [RequirePermission(Permissions.LocalizationManage)]
    [HttpPost("{id}/default")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public async Task<IActionResult> SetDefault(string id) => this.ToActionResult(await _languageService.SetDefault(id), Ok);

    /// <summary>Removes a language with its translations.</summary>
    [RequirePermission(Permissions.LocalizationManage)]
    [HttpDelete("{id}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Delete(string id) => this.ToActionResult(await _languageService.Delete(id), NoContent);
}
