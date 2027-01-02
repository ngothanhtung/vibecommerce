using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Infrastructure.Web.SmartTable;
using VibeCommerce.Module.Contacts.BackOffice.Services;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.BackOffice.Security;

namespace VibeCommerce.Module.Contacts.BackOfficeApi.Controllers;

[Area("Contacts")]
[RequirePermission(Permissions.ContactsView)]
[Route("api/contacts")]
public class ContactApiController(IContactAdminService contactService) : Controller
{
    private readonly IContactAdminService _contactService = contactService;

    /// <summary>A page of contact messages, filtered and sorted.</summary>
    [HttpPost("grid")]
    [ProducesResponseType<SmartTableResult<BackOffice.ViewModels.ContactListItem>>(StatusCodes.Status200OK)]
    public IActionResult Get([FromBody] SmartTableParam param) => Json(_contactService.GetGrid(param));

    /// <summary>Gets a contact message.</summary>
    [HttpGet("{id}")]
    [ProducesResponseType<BackOffice.ViewModels.ContactForm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(long id) => await _contactService.Get(id) is { } model ? Json(model) : NotFound();

    /// <summary>Deletes a contact message.</summary>
    [RequirePermission(Permissions.ContactsManage)]
    [HttpDelete("{id}")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public async Task<IActionResult> Delete(long id) => this.ToActionResult(await _contactService.Delete(id), Ok);
}
