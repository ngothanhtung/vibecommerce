using System;
using System.Globalization;
using System.Linq;
using System.Threading.Tasks;
using System.Xml.Linq;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.Configuration;
using VibeCommerce.Infrastructure;
using VibeCommerce.Module.Core.FrontStoreWeb.Extensions;
using VibeCommerce.Module.Core.Services;

namespace VibeCommerce.Module.Localization.FrontStoreWeb.Extensions;

/// <summary>
/// What search engines see of the theme shop: <c>/robots.txt</c>, <c>/sitemap.xml</c> (every public page in every language)
/// and which pages may be listed (<c>_LanguageAlternates</c> prints their canonical link, and "noindex" on the others).
/// </summary>
public static class StorefrontSeo
{
    /// <summary>false = keep search engines out: the theme shop runs beside the real one (a headless storefront), or is a test site.</summary>
    public const string AllowIndexingSetting = "FrontStore:AllowIndexing";

    /// <summary>The most addresses a sitemap may hold.</summary>
    private const int MaxAddresses = 50_000;

    private static readonly string[] FixedPages = ["/", "/news", "/contact"];
    private static readonly XNamespace Sitemap = "http://www.sitemaps.org/schemas/sitemap/0.9";
    private static readonly XNamespace Xhtml = "http://www.w3.org/1999/xhtml";

    public static IEndpointRouteBuilder MapStorefrontSeo(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/robots.txt", Robots);
        endpoints.MapGet("/sitemap.xml", GetSitemap);
        return endpoints;
    }

    /// <summary>
    /// A page for everybody: home, news, contact and what has a slug (products, categories, pages…). Cart, account, search,
    /// error pages and the like are not.
    /// </summary>
    public static bool IsPublicPage(HttpContext context) =>
        AllowsIndexing(context.RequestServices.GetService(typeof(IConfiguration)) as IConfiguration)
        && context.Response.StatusCode == StatusCodes.Status200OK
        && (FixedPages.Contains(context.Request.Path.Value?.TrimEnd('/') is { Length: > 0 } path ? path : "/", StringComparer.OrdinalIgnoreCase)
            || context.Items.ContainsKey(SlugRouteValueTransformer.SlugItem));

    /// <summary>Scheme and host of the shop: the configured address, so that the other names it answers to do not count as copies.</summary>
    public static string Origin(HttpContext context, IConfiguration configuration) =>
        Uri.TryCreate(configuration["FrontStore:BaseUrl"], UriKind.Absolute, out var configured)
            ? configured.GetLeftPart(UriPartial.Authority)
            : $"{context.Request.Scheme}://{context.Request.Host}";

    private static bool AllowsIndexing(IConfiguration configuration) => configuration.GetValue(AllowIndexingSetting, true);

    private static IResult Robots(HttpContext context, IConfiguration configuration)
    {
        // Pages that must not be listed say so themselves: a rule here would also match products such as /cartoon-tee.
        var text = AllowsIndexing(configuration)
            ? $"User-agent: *\nDisallow: /api/\nDisallow: /go/\n\nSitemap: {Origin(context, configuration)}{StorefrontCulture.UrlFor(context, GlobalConfiguration.DefaultCulture, "/sitemap.xml")}\n"
            : "User-agent: *\nDisallow: /\n";
        return Results.Text(text, "text/plain");
    }

    private static async Task<IResult> GetSitemap(HttpContext context, IConfiguration configuration, ISitemapService sitemap)
    {
        if (!AllowsIndexing(configuration))
        {
            return Results.NotFound();
        }

        var origin = Origin(context, configuration);
        var cultures = GlobalConfiguration.Cultures.Select(x => x.Id).ToList();
        string Address(string culture, string path) => origin + StorefrontCulture.UrlFor(context, culture, path);
        var pages = new[] { new SitemapEntry("", null, null), new SitemapEntry("news", null, null) }
            .Concat(await sitemap.GetEntries())
            .Take(MaxAddresses / Math.Max(1, cultures.Count))
            .Select(x => (Path: "/" + x.Slug, x.UpdatedOn));

        var urls = from page in pages
                   from culture in cultures
                   select new XElement(Sitemap + "url",
                       new XElement(Sitemap + "loc", Address(culture, page.Path)),
                       page.UpdatedOn is { } updatedOn ? new XElement(Sitemap + "lastmod", updatedOn.UtcDateTime.ToString("yyyy-MM-ddTHH:mm:ssZ", CultureInfo.InvariantCulture)) : null,
                       cultures.Count < 2 ? null : cultures
                           .Select(x => Alternate(x, Address(x, page.Path)))
                           .Append(Alternate("x-default", Address(GlobalConfiguration.DefaultCulture, page.Path))));
        var document = new XElement(Sitemap + "urlset", new XAttribute(XNamespace.Xmlns + "xhtml", Xhtml), urls);
        return Results.Text("<?xml version=\"1.0\" encoding=\"utf-8\"?>\n" + document.ToString(SaveOptions.DisableFormatting), "application/xml");
    }

    private static XElement Alternate(string language, string address) =>
        new(Xhtml + "link", new XAttribute("rel", "alternate"), new XAttribute("hreflang", language), new XAttribute("href", address));
}
