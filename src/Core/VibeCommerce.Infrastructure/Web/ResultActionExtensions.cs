using System;
using Microsoft.AspNetCore.Mvc;

namespace VibeCommerce.Infrastructure.Web;

/// <summary>Turns a service <see cref="Result"/> into the API response.</summary>
public static class ResultActionExtensions
{
    public const string ConflictMessage = "This changed in the meantime. Look at the current state and try again if it is still needed.";

    /// <summary>
    /// <paramref name="success"/> when the result succeeded; otherwise 404 for <see cref="ResultErrors.NotFound"/>,
    /// 403 for <see cref="ResultErrors.Forbidden"/>, 409 for <see cref="ResultErrors.Conflict"/>, else 400 <c>{ error = message }</c>.
    /// </summary>
    public static IActionResult ToActionResult(this ControllerBase controller, Result result, Func<IActionResult> success) =>
        result.Success ? success() : controller.Failure(result.Error);

    public static IActionResult ToActionResult<T>(this ControllerBase controller, Result<T> result, Func<T, IActionResult> success) =>
        result.Success ? success(result.Value) : controller.Failure(result.Error);

    public static IActionResult Failure(this ControllerBase controller, string error) => error switch
    {
        ResultErrors.NotFound => controller.NotFound(),
        ResultErrors.Forbidden => controller.Forbid(),
        ResultErrors.Conflict => controller.Conflict(new { error = ConflictMessage, code = ResultErrors.Conflict }),
        _ => controller.BadRequest(new { error })
    };
}
