using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Module.Contacts.BackOffice.Services;
using VibeCommerce.Module.Contacts.BackOffice.ViewModels;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.BackOffice.Security;

namespace VibeCommerce.Module.Contacts.BackOfficeApi.Controllers;

[Area("Contacts")]
[Authorize]
[Route("api/contact-area-translations")]
public class ContactAreaTranslationApiController(IContactAdminService contactService) : Controller
{
    private readonly IContactAdminService _contactService = contactService;

    /// <summary>Gets the name of a contact area in a language.</summary>
    [HttpGet("{id}")]
    [ProducesResponseType<ContactAreaTranslationForm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(long id, string culture) =>
        await _contactService.GetAreaTranslation(id, culture) is { } model ? Ok(model) : NotFound();

    /// <summary>Saves the name of a contact area in a language.</summary>
    [RequirePermission(Permissions.ContactsManage)]
    [HttpPut("{id}")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> Put(long id, string culture, [FromBody] ContactAreaTranslationForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return this.ToActionResult(await _contactService.SaveAreaTranslation(id, culture, model), Accepted);
    }
}
