using System.Collections.Generic;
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
[Route("api/menus")]
public class MenuApiController(IMenuAdminService menuService) : Controller
{
    private readonly IMenuAdminService _menuService = menuService;

    /// <summary>Lists menus.</summary>
    [HttpGet]
    [ProducesResponseType<IList<MenuListItem>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get() => Json(await _menuService.GetMenus());

    /// <summary>Gets a menu with its items.</summary>
    [HttpGet("{id}")]
    [ProducesResponseType<MenuForm>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Get(long id) => await _menuService.Get(id) is { } model ? Json(model) : NotFound();

    /// <summary>Adds items to a menu.</summary>
    [RequirePermission(Permissions.PagesManage)]
    [HttpPost("{id}/add-items")]
    [ProducesResponseType<IList<MenuItemForm>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> AddItem(long id, [FromBody] IList<MenuItemForm> model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return this.ToActionResult(await _menuService.AddItems(id, model), items => Ok(items));
    }

    /// <summary>Removes an item from a menu.</summary>
    [RequirePermission(Permissions.PagesManage)]
    [HttpDelete("delete-item/{id}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> DeleteItem(long id) => this.ToActionResult(await _menuService.DeleteItem(id), NoContent);

    /// <summary>Creates a menu.</summary>
    [RequirePermission(Permissions.PagesManage)]
    [HttpPost]
    [ProducesResponseType<MenuListItem>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Post([FromBody] MenuForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return Json(await _menuService.Create(model));
    }

    /// <summary>Updates a menu.</summary>
    [RequirePermission(Permissions.PagesManage)]
    [HttpPut("{id}")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> Put(long id, [FromBody] MenuForm model)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        return this.ToActionResult(await _menuService.Update(id, model), Accepted);
    }

    /// <summary>Deletes a menu.</summary>
    [RequirePermission(Permissions.PagesManage)]
    [HttpDelete("{id}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Delete(long id) => this.ToActionResult(await _menuService.Delete(id), NoContent);
}
