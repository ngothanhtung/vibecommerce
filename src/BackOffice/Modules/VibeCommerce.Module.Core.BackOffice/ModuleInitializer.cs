using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.DependencyInjection;
using VibeCommerce.Infrastructure.Modules;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.BackOffice.Security;
using VibeCommerce.Module.Core.BackOffice.Services;
using VibeCommerce.Module.Core.Security;

namespace VibeCommerce.Module.Core.BackOffice;

public class ModuleInitializer : IModuleInitializer
{
    public void ConfigureServices(IServiceCollection services)
    {
        services.AddHttpContextAccessor();
        services.AddScoped<IBackOfficeContext, BackOfficeContext>();

        // Staff only and closed by default: [Authorize], [RequirePermission] and undeclared endpoints all need a staff account.
        services.Configure<AuthorizationOptions>(BackOfficeAuthorization.Configure);
        // Permissions: [RequirePermission] policies, checked against the staff member's roles.
        services.AddSingleton<IPermissionProvider, StandardPermissionProvider>();
        services.AddVibePermissions();
        // API keys: requests with "Authorization: Bearer vbk_…" are signed in by the key instead of the session cookie.
        // Endpoints open to everyone (sign-in) keep the cookie.
        services.AddAuthentication().AddScheme<AuthenticationSchemeOptions, ApiKeyAuthenticationHandler>(ApiKeys.Scheme, null);
        services.Configure<CookieAuthenticationOptions>(IdentityConstants.ApplicationScheme, options =>
            options.ForwardDefaultSelector = context => ApiKeyAuthenticationHandler.Key(context.Request) != null
                && context.GetEndpoint()?.Metadata.GetMetadata<IAllowAnonymous>() == null ? ApiKeys.Scheme : null);
        services.AddTransient<IApiKeyAdminService, ApiKeyAdminService>();
        services.AddTransient<IWebhookAdminService, WebhookAdminService>();
        services.AddTransient<IEmailJobAdminService, EmailJobAdminService>();
        services.AddTransient<IMediaUploadService, MediaUploadService>();
        services.AddTransient<IMediaLibraryAdminService, MediaLibraryAdminService>();
        services.AddTransient<ITranslationAdminService, TranslationAdminService>();
        services.AddTransient<ILocationAdminService, LocationAdminService>();
        services.AddTransient<ICustomerGroupAdminService, CustomerGroupAdminService>();
        services.AddTransient<IAppSettingAdminService, AppSettingAdminService>();
        services.AddTransient<IEmailSettingsAdminService, EmailSettingsAdminService>();
        services.AddTransient<ISetupAdminService, SetupAdminService>();
        services.AddTransient<ICurrencyAdminService, CurrencyAdminService>();
        services.AddTransient<IWidgetAdminService, WidgetAdminService>();
        services.AddTransient<ILookupAdminService, LookupAdminService>();
        services.AddTransient<ICustomerAdminService, CustomerAdminService>();
        services.AddTransient<IStaffAdminService, StaffAdminService>();
        services.AddTransient<IRoleAdminService, RoleAdminService>();
        services.AddTransient<IStaffAccountEmailService, StaffAccountEmailService>();
        services.AddTransient<IPortalAccountAdminService, PortalAccountAdminService>();
        services.AddTransient<IPortalAccountEmailService, PortalAccountEmailService>();
        services.AddTransient<INotificationAdminService, NotificationAdminService>();
        services.AddTransient<ISecurityAdminService, SecurityAdminService>();
    }

    public void Configure(IApplicationBuilder app, IWebHostEnvironment env)
    {
    }
}
