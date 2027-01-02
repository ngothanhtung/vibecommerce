using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Module.Core.BackOffice.Services;
using VibeCommerce.Module.Core.BackOffice.ViewModels;
using VibeCommerce.Module.Core.BackOffice.Security;

namespace VibeCommerce.Module.Core.BackOfficeApi.Controllers;

/// <summary>
/// The rich-text editors' image library. Every staff member may browse it (the editor's picker); uploads go through
/// <c>POST api/common/upload</c>; renaming and deleting need <see cref="Permissions.MediaManage"/>.
/// </summary>
[Area("Core")]
[Authorize]
[Route("api/media")]
public class MediaLibraryApiController(IMediaLibraryAdminService mediaLibrary) : Controller
{
    private readonly IMediaLibraryAdminService _mediaLibrary = mediaLibrary;

    /// <summary>A page of library images, newest first.</summary>
    [HttpGet]
    [ProducesResponseType<MediaLibraryPage>(StatusCodes.Status200OK)]
    public async Task<IActionResult> List([FromQuery] MediaLibraryQuery query) => Ok(await _mediaLibrary.List(query));

    /// <summary>Gets a library image.</summary>
    [HttpGet("{id:long}")]
    [ProducesResponseType<MediaLibraryItemVm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(long id) => this.ToActionResult(await _mediaLibrary.Get(id), item => Ok(item));

    /// <summary>Content that uses an image.</summary>
    [HttpGet("{id:long}/usages")]
    [ProducesResponseType<System.Collections.Generic.IReadOnlyList<Services.MediaUsage>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Usages(long id) => this.ToActionResult(await _mediaLibrary.Usages(id), usages => Ok(usages));

    /// <summary>Changes the title and alternative text of an image.</summary>
    [HttpPut("{id:long}")]
    [RequirePermission(Permissions.MediaManage)]
    [ProducesResponseType<MediaLibraryItemVm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Update(long id, [FromBody] MediaLibraryUpdateForm form) =>
        this.ToActionResult(await _mediaLibrary.Update(id, form), item => Ok(item));

    /// <summary>Deletes an image and its file; refused while some content uses it.</summary>
    [HttpDelete("{id:long}")]
    [RequirePermission(Permissions.MediaManage)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Delete(long id) => this.ToActionResult(await _mediaLibrary.Delete(id), () => NoContent());
}
