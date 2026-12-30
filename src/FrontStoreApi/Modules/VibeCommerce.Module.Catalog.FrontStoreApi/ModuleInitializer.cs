using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using VibeCommerce.Infrastructure.Modules;
using VibeCommerce.Module.Catalog.FrontStoreApi.Sitemap;
using VibeCommerce.Module.Catalog.FrontStoreApi.Widgets;
using VibeCommerce.Module.Core.FrontStoreApi.Sitemap;
using VibeCommerce.Module.Core.FrontStoreApi.Widgets;

namespace VibeCommerce.Module.Catalog.FrontStoreApi;

public class ModuleInitializer : IModuleInitializer
{
    public void ConfigureServices(IServiceCollection services)
    {
        services.AddTransient<IStoreWidgetContentProvider, ProductWidgetContentProvider>();
        services.AddTransient<IStoreWidgetContentProvider, SimpleProductWidgetContentProvider>();
        services.AddTransient<IStoreWidgetContentProvider, CategoryWidgetContentProvider>();
        services.AddTransient<ISitemapSource, CatalogSitemapSource>();
    }

    public void Configure(IApplicationBuilder app, IWebHostEnvironment env)
    {
    }
}
