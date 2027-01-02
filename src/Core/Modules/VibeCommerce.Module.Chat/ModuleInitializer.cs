using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using VibeCommerce.Infrastructure.Modules;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Chat.Security;
using VibeCommerce.Module.Chat.Services;

namespace VibeCommerce.Module.Chat;

public class ModuleInitializer : IModuleInitializer
{
    public void ConfigureServices(IServiceCollection services)
    {
        services.AddSingleton<IPermissionProvider, SupportPermissionProvider>();
        services.AddSingleton<ChatRateLimiter>();
        services.AddScoped<IChatAccess, ChatAccess>();
        services.AddScoped<IChatService, ChatService>();
    }

    public void Configure(IApplicationBuilder app, IWebHostEnvironment env)
    {
    }
}
