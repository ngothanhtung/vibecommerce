using System;
using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure;

namespace VibeCommerce.Module.Chat.Services;

/// <summary>Turns a chat service's answer into the HTTP response: the value, or the code's status with a <see cref="ChatProblem"/>.</summary>
public static class ChatResults
{
    /// <param name="translate">Says the sentence in the reader's language; the admin app translates by itself.</param>
    public static IActionResult ToChatResult<T>(this ControllerBase controller, Result<T> result, Func<T, IActionResult> success, Func<string, string> translate = null) =>
        result.Success ? success(result.Value) : controller.ChatFailure(result.Error, translate);

    public static IActionResult ChatFailure(this ControllerBase controller, string code, Func<string, string> translate = null)
    {
        var message = ChatErrors.MessageOf(code);
        return controller.StatusCode(ChatErrors.StatusOf(code), new ChatProblem(translate?.Invoke(message) ?? message, code));
    }
}
