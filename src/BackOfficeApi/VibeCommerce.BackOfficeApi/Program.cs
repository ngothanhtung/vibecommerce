using System;
using System.Collections.Generic;
using System.Net;
using System.Threading.RateLimiting;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.OpenApi;
using Scalar.AspNetCore;
using VibeCommerce.Hosting;
using VibeCommerce.Hosting.OpenApi;
using VibeCommerce.Infrastructure.Json;
using VibeCommerce.Infrastructure.Modules;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Infrastructure.Web.ModelBinders;
using VibeCommerce.Module.Core.BackOfficeApi.Filters;

var builder = WebApplication.CreateBuilder(args);
builder.AddVibeCommerce(ModuleKind.BackOfficeApi);

var services = builder.Services;
services.ConfigureApplicationCookie(options =>
{
    options.Cookie.Name = ".Vibe.BackOffice";
    options.Cookie.SameSite = Microsoft.AspNetCore.Http.SameSiteMode.Strict;
    options.Cookie.SecurePolicy = Microsoft.AspNetCore.Http.CookieSecurePolicy.Always;
    options.ExpireTimeSpan = TimeSpan.FromHours(8);
    options.SlidingExpiration = true;
    // The SPA handles navigation; the API only answers with status codes.
    options.Events.OnRedirectToLogin = context => Status(context.HttpContext, HttpStatusCode.Unauthorized);
    options.Events.OnRedirectToAccessDenied = context => Status(context.HttpContext, HttpStatusCode.Forbidden);
});
// Re-check the staff account every minute: disabling it, changing its roles or "sign out everywhere" (new security
// stamp) ends its sessions quickly instead of after the default 30 minutes.
services.Configure<Microsoft.AspNetCore.Identity.SecurityStampValidatorOptions>(options => options.ValidationInterval = TimeSpan.FromMinutes(1));
services.AddAntiforgery(options =>
{
    options.HeaderName = "X-XSRF-Token";
    options.Cookie.Name = ".Vibe.BackOffice.Antiforgery";
    options.Cookie.SameSite = Microsoft.AspNetCore.Http.SameSiteMode.Strict;
});
services
    .AddControllers(options =>
    {
        options.ModelBinderProviders.Insert(0, new InvariantDecimalModelBinderProvider());
        options.Conventions.Add(new DescribeAllControllers());
        options.Filters.Add<CookieOnlyAutoValidateAntiforgeryTokenAuthorizationFilter>();
        options.Filters.Add<ApiKeyFilter>();
        // Staff without two-step sign-in while the store requires it reach only their account pages; changes are audited.
        options.Filters.Add<TwoFactorRequiredFilter>();
        options.Filters.Add<AuditLogFilter>();
    })
    .AddDataAnnotationsLocalization(o => o.DataAnnotationLocalizerProvider = (_, factory) => factory.Create(null))
    // System.Text.Json, shaped like the former Newtonsoft output (camelCase incl. dictionary keys, lenient input).
    .AddJsonOptions(options => VibeJson.ConfigureWeb(options.JsonSerializerOptions))
    .AddVibeModuleParts();
services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy(BackOfficeRateLimits.Auth, context =>
        RateLimitPartition.GetFixedWindowLimiter(context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            _ => new FixedWindowRateLimiterOptions { PermitLimit = 10, Window = TimeSpan.FromMinutes(1) }));
});
services.AddOpenApi(options => options.AddVibeDocument(new VibeApiDescription
{
    Title = "VibeCommerce BackOffice API",
    Description = "Admin API used by the back office app; only staff accounts sign in. Cookie session: GET /api/account/antiforgery issues the XSRF-TOKEN cookie, "
        + "POST /api/account/login signs in, and every request that changes something sends the XSRF-TOKEN value in the X-XSRF-Token header. "
        + "Other software signs in with an API key instead (made in the admin, System > API keys): Authorization: Bearer vbk_…, no cookie and no antiforgery header. A key acts for the staff member who made it, within the permissions given to it; sign-in, staff, roles, security, setup, keys and webhooks are not open to keys. "
        + "A record that does not exist answers 404, a refused change 400 with { error }. Lists are read with POST .../grid: page, sort and filters in the body. Files are sent as multipart/form-data.",
    Server = "https://localhost:7200",
    ClosedByDefault = true,
    ProblemDetails = false,
    AlternativeSchemes = new Dictionary<string, OpenApiSecurityScheme>
    {
        ["ApiKey"] = new() { Type = SecuritySchemeType.Http, Scheme = "bearer", Description = "An API key (vbk_…) made in the admin." }
    },
    AccountSchemes = new Dictionary<string, OpenApiSecurityScheme>
    {
        ["Session"] = new() { Type = SecuritySchemeType.ApiKey, In = ParameterLocation.Cookie, Name = ".Vibe.BackOffice", Description = "Cookie set by POST /api/account/login." }
    }
}));
services.AddProblemDetails();

var app = builder.Build();

if (!app.Environment.IsDevelopment())
{
    app.UseExceptionHandler();
    app.UseHsts();
}

app.UseHttpsRedirection();
app.UseVibeUserContent();
app.UseRouting();
app.UseAuthentication();
app.UseRateLimiter();
app.UseAuthorization();
app.UseVibeRequestLocalization();
app.MapControllers();
if (app.Environment.IsDevelopment())
{
    // The API description stays readable without signing in during development (the fallback policy closes everything else).
    app.MapOpenApi().AllowAnonymous();
    app.MapScalarApiReference("/docs", options => options.WithTitle("VibeCommerce BackOffice API")).AllowAnonymous();
}

app.UseVibeModules();

app.Run();

static Task Status(HttpContext context, HttpStatusCode status)
{
    context.Response.StatusCode = (int)status;
    return Task.CompletedTask;
}
