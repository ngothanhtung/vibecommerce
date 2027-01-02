using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
using VibeCommerce.Infrastructure.Modules;
using VibeCommerce.Module.Chat.FrontStoreWeb.Hubs;
using VibeCommerce.Module.Chat.Realtime;

namespace VibeCommerce.Module.Chat.FrontStoreWeb;

public class ModuleInitializer : IModuleInitializer
{
    public void ConfigureServices(IServiceCollection services) => services.AddChatHub<CustomerChatHub>();

    public void Configure(IApplicationBuilder app, IWebHostEnvironment env) =>
        ((IEndpointRouteBuilder)app).MapChatHub<CustomerChatHub>("FrontStore:BaseUrl", CustomerChatHub.Identify);
}
