using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.DependencyInjection;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Chat.Models;
using VibeCommerce.Module.Chat.Realtime;
using VibeCommerce.Module.Chat.Services;
using VibeCommerce.Module.Core.Models;

namespace VibeCommerce.Module.Chat.BackOfficeApi.Hubs;

/// <summary>Live chat for staff, on the back office host. Not for API keys: a key answers no customers.</summary>
[Authorize]
public class AgentChatHub(ChatConnections connections, IChatService chat) : ChatHub(connections, chat)
{
    protected override ParticipantKind Kind => ParticipantKind.Agent;

    /// <summary>
    /// The staff member of the request's cookie. Their session must be current (signing out everywhere ends it at once here,
    /// not with the next check of the cookie), and <see cref="IChatAccess"/> covers the account, its permissions and two-step
    /// sign-in where the store asks for it.
    /// </summary>
    internal static async Task<ChatVisitor> Identify(HttpContext context)
    {
        if (context.User.IsApiKey())
        {
            return ChatVisitor.Refused(StatusCodes.Status403Forbidden, ChatErrors.ApiKeyNotAllowed);
        }

        var services = context.RequestServices;
        var user = AccountAudiences.Of(context.User) == AccountAudiences.Staff
            ? await services.GetRequiredService<SignInManager<User>>().ValidateSecurityStampAsync(context.User) : null;
        if (user == null)
        {
            return ChatVisitor.Refused(StatusCodes.Status401Unauthorized, ChatErrors.Forbidden);
        }

        return await services.GetRequiredService<IChatAccess>().GetAgent(user.Id) != null
            ? ChatVisitor.Of(user.Id)
            : ChatVisitor.Refused(StatusCodes.Status403Forbidden, ChatErrors.Forbidden);
    }
}
