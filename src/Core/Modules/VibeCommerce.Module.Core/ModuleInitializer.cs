using System;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Primitives;
using VibeCommerce.Infrastructure;
using VibeCommerce.Infrastructure.Events;
using VibeCommerce.Module.Core.Events;
using VibeCommerce.Infrastructure.Modules;
using VibeCommerce.Module.Core.Emails;
using VibeCommerce.Module.Core.Extensions;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Core.Services;

namespace VibeCommerce.Module.Core;

public class ModuleInitializer : IModuleInitializer
{
    public void ConfigureServices(IServiceCollection serviceCollection)
    {
        serviceCollection.AddTransient<IEntityService, EntityService>();
        serviceCollection.AddTransient<IMediaService, MediaService>();
        serviceCollection.AddTransient<IMediaUsageProvider, CoreMediaUsageProvider>();
        serviceCollection.AddTransient<IThemeService, ThemeService>();
        serviceCollection.AddTransient<ISitemapService, SitemapService>();
        if (GlobalConfiguration.HostKind == ModuleKind.FrontStoreWeb)
        {
            serviceCollection.AddHostedService<ThemeCatalogPublisher>();
        }

        serviceCollection.AddTransient<IWidgetInstanceService, WidgetInstanceService>();
        serviceCollection.AddScoped<IWorkContext, WorkContext>();
        serviceCollection.AddScoped<ISmsSender, SmsSender>();
        serviceCollection.AddSingleton<SettingDefinitionProvider>();
        serviceCollection.AddScoped<ISettingService, SettingService>();
        serviceCollection.AddScoped<ICurrencyService, CurrencyService>();
        serviceCollection.AddTransient<IAffiliateService, AffiliateService>();
        serviceCollection.AddTransient<ILocationValidator, LocationValidator>();
        serviceCollection.AddTransient<IDomainEventHandler<UserSignedIn>, UserSignedInAffiliateHandler>();
        serviceCollection.AddHttpContextAccessor();
        serviceCollection.AddTransient<IAuditLogger, AuditLogger>();
        serviceCollection.AddTransient<IStaffNotifier, StaffNotifier>();
        serviceCollection.AddTransient<IWebhookPublisher, WebhookPublisher>();
        serviceCollection.AddTransient<IWebhookSender, WebhookSender>();
        serviceCollection.AddTransient<IDomainEventHandler<CustomerRegistered>, CustomerRegisteredWebhookHandler>();
        serviceCollection.AddHttpClient(WebhookSender.HttpClientName, client => client.Timeout = TimeSpan.FromSeconds(10))
            .ConfigurePrimaryHttpMessageHandler(WebhookSender.Handler)
            // The address may carry a token of the receiver: keep it out of the logs (every attempt is in the delivery list).
            .RemoveAllLoggers();
        serviceCollection.AddOptions<EmailWorkerOptions>().BindConfiguration(EmailWorkerOptions.Section).ValidateDataAnnotations().ValidateOnStart();
        serviceCollection.AddScoped<IEmailQueue, EmailQueue>();
        serviceCollection.AddScoped<EmailQueueStatistics>();
        serviceCollection.AddTransient<EmailWriter>();
        serviceCollection.AddScoped<IAccountEmails, AccountEmails>();
        serviceCollection.AddTransient<IEmailTemplate, AccountInvitationEmailTemplate>();
        serviceCollection.AddTransient<IEmailTemplate, PasswordResetEmailTemplate>();
        serviceCollection.AddSingleton<EmailWorkerState>();
        serviceCollection.AddSingleton<IEmailDispatcher, EmailDispatcher>();
        if (GlobalConfiguration.RunsBackgroundJobs)
        {
            serviceCollection.AddHostedService<EmailDispatchBackgroundService>();
            serviceCollection.AddHostedService<WebhookDeliveryBackgroundService>();
            serviceCollection.AddHostedService<AuditLogCleanupBackgroundService>();
        }
    }

    public void Configure(IApplicationBuilder app, IWebHostEnvironment env)
    {
        var configuration = app.ApplicationServices.GetRequiredService<IConfiguration>();
        StoreTime.Configure(configuration["Global.TimeZoneId"]);
        ChangeToken.OnChange(configuration.GetReloadToken, () => StoreTime.Configure(configuration["Global.TimeZoneId"]));
    }
}
