using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using VibeCommerce.Infrastructure;
using VibeCommerce.Infrastructure.Events;
using VibeCommerce.Infrastructure.Modules;
using VibeCommerce.Module.Chat.BackOffice.Services;
using VibeCommerce.Module.Core.Events;

namespace VibeCommerce.Module.Chat.BackOffice;

public class ModuleInitializer : IModuleInitializer
{
    public void ConfigureServices(IServiceCollection services)
    {
        services.AddScoped<IChatAgentService, ChatAgentService>();
        services.AddTransient<IDomainEventHandler<StaffAccessChanged>, StaffAccessChatHandler>();
        if (GlobalConfiguration.RunsBackgroundJobs)
        {
            services.AddHostedService<ChatAccessBackgroundService>();
        }
    }

    public void Configure(IApplicationBuilder app, IWebHostEnvironment env)
    {
    }
}
