using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Module.Core.BackOffice.Security;
using VibeCommerce.Module.Core.BackOffice.Services;
using VibeCommerce.Module.Core.BackOffice.ViewModels;

namespace VibeCommerce.Module.Core.BackOfficeApi.Controllers;

/// <summary>Currencies shoppers can see prices in, their rates and the one each language starts with.</summary>
[Area("Core")]
[RequirePermission(Permissions.StoreSettingsManage)]
[Route("api/currencies")]
public class CurrencyApiController(ICurrencyAdminService currencyService) : Controller
{
    private readonly ICurrencyAdminService _currencyService = currencyService;

    /// <summary>Gets the currencies shoppers can pick, with their rates.</summary>
    [HttpGet]
    [ProducesResponseType<CurrencySettingsVm>(StatusCodes.Status200OK)]
    public IActionResult Get() => Json(_currencyService.Get());

    /// <summary>Saves the currencies shoppers can pick, with their rates.</summary>
    [RequirePermission(Permissions.StoreSettingsManage)]
    [HttpPut]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Put([FromBody] CurrencySettingsForm model) => this.ToActionResult(await _currencyService.Save(model), NoContent);
}
