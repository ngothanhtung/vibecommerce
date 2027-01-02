using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
using VibeCommerce.Infrastructure.Modules;
using VibeCommerce.Module.Chat.BackOfficeApi.Hubs;
using VibeCommerce.Module.Chat.Realtime;

namespace VibeCommerce.Module.Chat.BackOfficeApi;

public class ModuleInitializer : IModuleInitializer
{
    public void ConfigureServices(IServiceCollection services) => services.AddChatHub<AgentChatHub>();

    public void Configure(IApplicationBuilder app, IWebHostEnvironment env) =>
        ((IEndpointRouteBuilder)app).MapChatHub<AgentChatHub>("BackOffice:BaseUrl", AgentChatHub.Identify);
}
