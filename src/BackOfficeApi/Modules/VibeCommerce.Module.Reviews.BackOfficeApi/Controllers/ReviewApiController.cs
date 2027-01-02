using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Infrastructure.Web.SmartTable;
using VibeCommerce.Module.Reviews.BackOffice.Services;
using VibeCommerce.Module.Reviews.Models;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.BackOffice.Security;

namespace VibeCommerce.Module.Reviews.BackOfficeApi.Controllers;

[Area("Reviews")]
[RequirePermission(Permissions.ReviewsView)]
[Route("api/reviews")]
public class ReviewApiController(IReviewAdminService reviewService) : Controller
{
    private readonly IReviewAdminService _reviewService = reviewService;

    /// <summary>The newest reviews with a status.</summary>
    [HttpGet]
    [ProducesResponseType<System.Collections.Generic.IList<BackOffice.ViewModels.ReviewListItem>>(StatusCodes.Status200OK)]
    public IActionResult Get(int status, int numRecords) => Json(_reviewService.GetRecentReviews((ReviewStatus)status, numRecords));

    /// <summary>A page of product reviews, filtered and sorted.</summary>
    [HttpPost("grid")]
    [ProducesResponseType<SmartTableResult<BackOffice.ViewModels.ReviewListItem>>(StatusCodes.Status200OK)]
    public IActionResult List([FromBody] SmartTableParam param) => Json(_reviewService.GetReviewGrid(param));

    /// <summary>Approves or refuses a review.</summary>
    [RequirePermission(Permissions.ReviewsManage)]
    [HttpPost("change-status/{id}")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> ChangeStatus(long id, [FromBody] int statusId) =>
        this.ToActionResult(await _reviewService.ChangeReviewStatus(id, statusId), Accepted);
}
