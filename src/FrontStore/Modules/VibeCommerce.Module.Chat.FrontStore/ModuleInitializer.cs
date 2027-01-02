using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using VibeCommerce.Infrastructure.Modules;
using VibeCommerce.Module.Chat.FrontStore.Services;
using VibeCommerce.Module.Chat.Services;

namespace VibeCommerce.Module.Chat.FrontStore;

public class ModuleInitializer : IModuleInitializer
{
    public void ConfigureServices(IServiceCollection services)
    {
        services.AddScoped<ICustomerChatService, CustomerChatService>();
        services.AddTransient<IChatCardSource, ProductChatCardSource>();
        services.AddTransient<IChatCardSource, OrderChatCardSource>();
    }

    public void Configure(IApplicationBuilder app, IWebHostEnvironment env)
    {
    }
}
