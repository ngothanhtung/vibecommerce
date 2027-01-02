using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Web.SmartTable;
using VibeCommerce.Module.Pricing.BackOffice.Services;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.BackOffice.Security;

namespace VibeCommerce.Module.Pricing.BackOfficeApi.Controllers;

[Area("Pricing")]
[RequirePermission(Permissions.DiscountsView)]
[Route("api/cart-rule-usages")]
public class CartRuleUsageApiController(ICartRuleAdminService cartRuleService) : Controller
{
    private readonly ICartRuleAdminService _cartRuleService = cartRuleService;

    /// <summary>A page of discount usages, filtered and sorted.</summary>
    [HttpPost("grid")]
    [ProducesResponseType<SmartTableResult<BackOffice.ViewModels.CartRuleUsageListItem>>(StatusCodes.Status200OK)]
    public IActionResult List([FromBody] SmartTableParam param) => Json(_cartRuleService.GetUsageGrid(param));
}
