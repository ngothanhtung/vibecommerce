using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Module.Cms.BackOffice.Services;
using VibeCommerce.Module.Cms.BackOffice.ViewModels;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.BackOffice.Security;

namespace VibeCommerce.Module.Cms.BackOfficeApi.Controllers;

[Area("Cms")]
[Authorize]
[Route("api/page-translations")]
public class PageTranslationApiController(IPageAdminService pageService) : Controller
{
    private readonly IPageAdminService _pageService = pageService;

    /// <summary>Gets the texts of a page in a language.</summary>
    [HttpGet("{id}")]
    [ProducesResponseType<PageTranslationForm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(long id, string culture) =>
        await _pageService.GetTranslation(id, culture) is { } model ? Ok(model) : NotFound();

    /// <summary>Saves the texts of a page in a language.</summary>
    [RequirePermission(Permissions.PagesManage)]
    [HttpPut("{id}")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> Put(long id, string culture, [FromBody] PageTranslationForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return this.ToActionResult(await _pageService.SaveTranslation(id, culture, model), Accepted);
    }
}
