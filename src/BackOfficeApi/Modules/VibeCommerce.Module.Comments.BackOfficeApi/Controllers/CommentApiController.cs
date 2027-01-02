using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Infrastructure.Web.SmartTable;
using VibeCommerce.Module.Comments.BackOffice.Services;
using VibeCommerce.Module.Comments.Models;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.BackOffice.Security;

namespace VibeCommerce.Module.Comments.BackOfficeApi.Controllers;

[Area("Comments")]
[RequirePermission(Permissions.ReviewsView)]
[Route("api/comments")]
public class CommentApiController(ICommentAdminService commentService) : Controller
{
    private readonly ICommentAdminService _commentService = commentService;

    /// <summary>The newest comments with a status.</summary>
    [HttpGet]
    [ProducesResponseType<System.Collections.Generic.IList<BackOffice.ViewModels.RecentComment>>(StatusCodes.Status200OK)]
    public IActionResult Get(int status, int numRecords) => Json(_commentService.GetRecent((CommentStatus)status, numRecords));

    /// <summary>A page of comments, filtered and sorted.</summary>
    [HttpPost("grid")]
    [ProducesResponseType<SmartTableResult<BackOffice.ViewModels.CommentGridItem>>(StatusCodes.Status200OK)]
    public IActionResult List([FromBody] SmartTableParam param) => Json(_commentService.GetGrid(param));

    /// <summary>Approves or refuses a comment.</summary>
    [RequirePermission(Permissions.ReviewsManage)]
    [HttpPost("change-status/{id}")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> ChangeStatus(long id, [FromBody] int statusId) =>
        this.ToActionResult(await _commentService.ChangeStatus(id, statusId), Accepted);
}
