using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using VibeCommerce.Infrastructure.Modules;
using VibeCommerce.Module.Core.FrontStoreApi.Sitemap;
using VibeCommerce.Module.News.FrontStoreApi.Sitemap;

namespace VibeCommerce.Module.News.FrontStoreApi;

public class ModuleInitializer : IModuleInitializer
{
    public void ConfigureServices(IServiceCollection services) => services.AddTransient<ISitemapSource, NewsSitemapSource>();

    public void Configure(IApplicationBuilder app, IWebHostEnvironment env)
    {
    }
}
