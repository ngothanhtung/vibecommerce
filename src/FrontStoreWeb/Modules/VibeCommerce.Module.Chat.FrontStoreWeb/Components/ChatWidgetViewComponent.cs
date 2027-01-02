using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Module.Chat.FrontStore.Services;
using VibeCommerce.Module.Core.Extensions;

namespace VibeCommerce.Module.Chat.FrontStoreWeb.Components;

/// <param name="IsSignedIn">The page needs an antiforgery token for its requests.</param>
/// <param name="IsKnown">An account or a guest: they may have conversations. Nobody else is asked about.</param>
public sealed record ChatWidgetModel(bool IsSignedIn, bool IsKnown);

/// <summary>
/// The chat button and panel of every shop page: <c>@await Component.InvokeAsync("ChatWidget")</c> in a theme's _Layout, after
/// ui.js. Renders nothing while live chat is off. Behaviour: wwwroot/chat.js.
/// </summary>
public class ChatWidgetViewComponent(ICustomerChatService chatService) : ViewComponent
{
    private readonly ICustomerChatService _chatService = chatService;

    public IViewComponentResult Invoke()
    {
        if (!_chatService.IsEnabled)
        {
            return Content(string.Empty);
        }

        var signedIn = UserClaimsPrincipal.Identity?.IsAuthenticated == true;
        return View(this.GetViewPath(), new ChatWidgetModel(signedIn, signedIn || Request.Cookies.ContainsKey(WorkContext.UserGuidCookiesName)));
    }
}
