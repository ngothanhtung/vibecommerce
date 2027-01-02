using VibeCommerce.Infrastructure.Events;
using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.DependencyInjection;
using VibeCommerce.Infrastructure;
using VibeCommerce.Infrastructure.Modules;
using VibeCommerce.Module.Catalog.Services;
using VibeCommerce.Module.Core.Emails;
using VibeCommerce.Module.Orders.Emails;
using VibeCommerce.Module.Orders.Events;
using VibeCommerce.Module.Orders.Services;

namespace VibeCommerce.Module.Orders;

public class ModuleInitializer : IModuleInitializer
{
    public void ConfigureServices(IServiceCollection services)
    {
        services.AddTransient<IOrderService, OrderService>();
        services.AddTransient<VibeCommerce.Module.Core.Services.IMediaUsageProvider, OrdersMediaUsageProvider>();
        services.AddTransient<IOrderStockService, OrderStockService>();
        services.AddTransient<VibeCommerce.Module.Inventory.Services.IInventoryCheckProvider, OrderStockCheckProvider>();
        services.AddTransient<IBestSellingProducts, BestSellingProducts>();
        services.AddScoped<IOrderEmails, OrderEmails>();
        services.AddTransient<IEmailTemplate, OrderPlacedEmailTemplate>();
        services.AddTransient<IEmailTemplate, PaymentSucceededEmailTemplate>();
        services.AddTransient<IEmailTemplate, OrderCanceledEmailTemplate>();
        services.AddTransient<IEmailTemplate, RefundSucceededEmailTemplate>();
        services.AddTransient<IEmailTemplate, ShipmentDispatchedEmailTemplate>();
        services.AddTransient<IEmailTemplate, GiftCardEmailTemplate>();
        services.AddTransient<IEmailTemplate, ReturnRequestEmailTemplate>();
        foreach (var type in AffiliateEmailTemplate.Types)
        {
            services.AddTransient<IEmailTemplate>(x => ActivatorUtilities.CreateInstance<AffiliateEmailTemplate>(x, type));
        }

        services.AddTransient<IReturnRequestService, ReturnRequestService>();
        services.AddTransient<IGiftCardEmailService, GiftCardEmailService>();
        services.AddTransient<IAffiliateEmailService, AffiliateEmailService>();
        services.AddTransient<IAffiliateRateResolver, AffiliateRateResolver>();
        services.AddTransient<IAffiliateTierService, AffiliateTierService>();
        services.AddTransient<IAffiliateCommissionService, AffiliateCommissionService>();
        services.AddTransient<IAffiliateProgramService, AffiliateProgramService>();
        if (GlobalConfiguration.RunsBackgroundJobs)
        {
            services.AddHostedService<OrderCancellationBackgroundService>();
            services.AddHostedService<AffiliateMaintenanceBackgroundService>();
        }
        services.AddTransient<IDomainEventHandler<OrderChanged>, OrderChangedCreateOrderHistoryHandler>();
        services.AddTransient<IDomainEventHandler<OrderCreated>, OrderCreatedCreateOrderHistoryHandler>();
        services.AddTransient<IDomainEventHandler<OrderCreated>, OrderCreatedClearCartHandler>();
        services.AddTransient<IDomainEventHandler<OrderCreated>, OrderCreatedNotifyStaffHandler>();
        services.AddTransient<IDomainEventHandler<OrderCreated>, OrderRewardPointsHandler>();
        services.AddTransient<IDomainEventHandler<OrderChanged>, OrderRewardPointsHandler>();
        services.AddTransient<IDomainEventHandler<OrderCreated>, OrderGiftCardHandler>();
        services.AddTransient<IDomainEventHandler<OrderChanged>, OrderGiftCardHandler>();
        services.AddTransient<IDomainEventHandler<OrderCreated>, AffiliateCommissionHandler>();
        services.AddTransient<IDomainEventHandler<OrderChanged>, AffiliateCommissionHandler>();
        services.AddTransient<IDomainEventHandler<OrderChanged>, OrderStockHandler>();
        // After the others: what is announced includes what they changed.
        services.AddTransient<IOrderWebhookData, OrderWebhookData>();
        services.AddTransient<IDomainEventHandler<OrderCreated>, OrderWebhookHandler>();
        services.AddTransient<IDomainEventHandler<OrderChanged>, OrderWebhookHandler>();
        // After the order history: a canceled order's line there identifies the email.
        services.AddTransient<IDomainEventHandler<OrderCreated>, OrderEmailHandler>();
        services.AddTransient<IDomainEventHandler<OrderChanged>, OrderEmailHandler>();
    }

    public void Configure(IApplicationBuilder app, Microsoft.AspNetCore.Hosting.IWebHostEnvironment env)
    {
    }
}
