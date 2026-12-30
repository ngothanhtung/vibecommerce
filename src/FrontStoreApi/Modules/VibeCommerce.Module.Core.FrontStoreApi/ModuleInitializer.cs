using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using VibeCommerce.Infrastructure.Modules;

namespace VibeCommerce.Module.Core.FrontStoreApi;

public class ModuleInitializer : IModuleInitializer
{
    public void ConfigureServices(IServiceCollection services) => services.AddHostedService<StorefrontRevalidationService>();

    public void Configure(IApplicationBuilder app, IWebHostEnvironment env)
    {
    }
}
