using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using VibeCommerce.Infrastructure.Modules;
using VibeCommerce.Module.Payments.BackOffice.Services;
using VibeCommerce.Module.Payments.BackOffice.Services.Refunds;

namespace VibeCommerce.Module.Payments.BackOffice;

public class ModuleInitializer : IModuleInitializer
{
    public void ConfigureServices(IServiceCollection services)
    {
        services.AddTransient<IPaymentProviderAdminService, PaymentProviderAdminService>();
        services.AddTransient<IPaymentAdminService, PaymentAdminService>();
        services.AddTransient<IRefundAdminService, RefundAdminService>();
        services.AddTransient<IRefundGateway, StripeRefundGateway>();
        services.AddTransient<IRefundGateway, PaypalRefundGateway>();
        services.AddTransient<IRefundGateway, MomoRefundGateway>();
    }

    public void Configure(IApplicationBuilder app, IWebHostEnvironment env)
    {
    }
}
