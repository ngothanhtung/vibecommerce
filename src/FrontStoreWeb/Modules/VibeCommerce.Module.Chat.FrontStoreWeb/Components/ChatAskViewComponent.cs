using Microsoft.AspNetCore.Mvc;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Module.Chat.FrontStore.Services;

namespace VibeCommerce.Module.Chat.FrontStoreWeb.Components;

/// <param name="Type">"product" or "order".</param>
public sealed record ChatAskModel(string Type, long Id, string Title, string ImageUrl, string CssClass);

/// <summary>
/// A button that opens the chat with a question about a product or an order of the customer:
/// <c>@await Component.InvokeAsync("ChatAsk", new { type = "product", id = Model.Id, title = Model.Name })</c>. The server looks
/// the product or order up again when the message is sent; title and image are only what the shopper sees until then.
/// </summary>
public class ChatAskViewComponent(ICustomerChatService chatService) : ViewComponent
{
    private readonly ICustomerChatService _chatService = chatService;

    public IViewComponentResult Invoke(string type, long id, string title, string imageUrl = null, string cssClass = null) => _chatService.IsEnabled
        ? View(this.GetViewPath(), new ChatAskModel(type, id, title, imageUrl, cssClass))
        : Content(string.Empty);
}
