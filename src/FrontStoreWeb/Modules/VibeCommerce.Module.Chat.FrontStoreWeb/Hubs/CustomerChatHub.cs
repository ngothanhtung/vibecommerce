using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.DependencyInjection;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Chat.Models;
using VibeCommerce.Module.Chat.Realtime;
using VibeCommerce.Module.Chat.Services;
using VibeCommerce.Module.Core.Extensions;
using VibeCommerce.Module.Core.Models;

namespace VibeCommerce.Module.Chat.FrontStoreWeb.Hubs;

/// <summary>Live chat for shoppers, on the theme storefront. Sellers and shippers sign in to this host too, but not for this.</summary>
public class CustomerChatHub(ChatConnections connections, IChatService chat) : ChatHub(connections, chat)
{
    protected override ParticipantKind Kind => ParticipantKind.Customer;

    /// <summary>
    /// The signed-in customer, or the guest of the cookie. A guest exists once the first message was sent: no cookie can be set
    /// on a WebSocket, so none is made here.
    /// </summary>
    internal static async Task<ChatVisitor> Identify(HttpContext context)
    {
        var services = context.RequestServices;
        var audience = AccountAudiences.Of(context.User);
        if (audience is not (null or AccountAudiences.Customer))
        {
            return ChatVisitor.Refused(StatusCodes.Status403Forbidden, ChatErrors.AccountNotAllowed);
        }

        var user = audience == null
            ? await services.GetRequiredService<IWorkContext>().FindGuestUser()
            : await services.GetRequiredService<SignInManager<User>>().ValidateSecurityStampAsync(context.User);
        return user != null && await services.GetRequiredService<IChatAccess>().GetCustomer(user.Id) != null
            ? ChatVisitor.Of(user.Id)
            : ChatVisitor.Refused(StatusCodes.Status401Unauthorized, ChatErrors.Forbidden);
    }
}
