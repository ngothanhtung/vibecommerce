using System.Threading.Tasks;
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

    [HttpGet]
    public IActionResult Get() => Json(_currencyService.Get());

    [RequirePermission(Permissions.StoreSettingsManage)]
    [HttpPut]
    public async Task<IActionResult> Put([FromBody] CurrencySettingsForm model) => this.ToActionResult(await _currencyService.Save(model), NoContent);
}
