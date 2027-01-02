using System.Net;
using System.Text.RegularExpressions;
using Ganss.Xss;

namespace VibeCommerce.Infrastructure.Web;

/// <summary>
/// Cleans rich-text HTML coming from the admin editors before it is stored and later rendered
/// with Html.Raw on the storefront. Removes scripts, iframes, event handlers, javascript: URLs and
/// other markup outside a safe allow-list (headings, lists, tables, links, images, basic styling).
/// </summary>
public static class HtmlContent
{
    private static readonly HtmlSanitizer Sanitizer = CreateSanitizer();

    private static HtmlSanitizer CreateSanitizer()
    {
        var sanitizer = new HtmlSanitizer();
        sanitizer.AllowedSchemes.Clear();
        foreach (var scheme in new[] { "http", "https", "mailto", "tel" })
        {
            sanitizer.AllowedSchemes.Add(scheme);
        }
        sanitizer.AllowedAttributes.Add("class");
        sanitizer.AllowedAttributes.Add("rel");
        sanitizer.AllowedAttributes.Add("target");
        sanitizer.PostProcessNode += (_, e) =>
        {
            // Links that open a new tab must not hand the opener to the target page.
            if (e.Node is AngleSharp.Dom.IElement element && element.LocalName == "a" && element.HasAttribute("target"))
            {
                element.SetAttribute("rel", "noopener noreferrer");
            }
        };
        return sanitizer;
    }

    public static string Sanitize(string html)
    {
        return string.IsNullOrEmpty(html) ? html : Sanitizer.Sanitize(html);
    }

    /// <summary>
    /// <see cref="Sanitize"/> for optional editor fields (staff notes): null when nothing is left to show
    /// (blank, or only empty paragraphs; a lone image or table still counts).
    /// </summary>
    public static string SanitizeOrNull(string html)
    {
        if (string.IsNullOrWhiteSpace(html))
        {
            return null;
        }

        var clean = Sanitizer.Sanitize(html).Trim();
        var hasContent = ToPlainText(clean).Length > 0 || Regex.IsMatch(clean, @"<(img|table|hr)\b", RegexOptions.IgnoreCase);
        return hasContent ? clean : null;
    }

    /// <summary>
    /// Plain text of editor HTML (summaries for cards and meta descriptions): tags dropped (block ends become
    /// spaces), entities decoded (&amp;nbsp; included), whitespace collapsed.
    /// </summary>
    public static string ToPlainText(string html)
    {
        if (string.IsNullOrEmpty(html))
        {
            return string.Empty;
        }

        var text = Regex.Replace(html, @"</(p|div|li|h[1-6])>|<br\s*/?>", " ", RegexOptions.IgnoreCase);
        text = Regex.Replace(text, "<[^>]+>", string.Empty);
        text = WebUtility.HtmlDecode(text).Replace('\u00a0', ' ');
        return Regex.Replace(text, @"\s+", " ").Trim();
    }

    /// <summary>
    /// The plain text part of an email: paragraphs and table rows on lines of their own, links followed by their address.
    /// </summary>
    public static string ToTextEmail(string html)
    {
        if (string.IsNullOrEmpty(html))
        {
            return string.Empty;
        }

        // The layout of the source means nothing in HTML.
        var text = Regex.Replace(html, @"\s+", " ");
        text = Regex.Replace(text, @"<a\b[^>]*?\bhref=""([^""]*)""[^>]*>(.*?)</a>", x =>
        {
            var (address, label) = (x.Groups[1].Value, Regex.Replace(x.Groups[2].Value, "<[^>]+>", "").Trim());
            return label.Length == 0 || label == address ? address : $"{label}: {address}";
        }, RegexOptions.IgnoreCase);
        text = Regex.Replace(text, @"</t[dh]>\s*(?=<t[dh]\b)", "  ", RegexOptions.IgnoreCase);
        text = Regex.Replace(text, @"<li\b[^>]*>", "- ", RegexOptions.IgnoreCase);
        text = Regex.Replace(text, @"</(p|h[1-6]|table|ul|ol|blockquote)>", "\n\n", RegexOptions.IgnoreCase);
        text = Regex.Replace(text, @"</(div|tr|li)>|<br\s*/?>", "\n", RegexOptions.IgnoreCase);
        text = WebUtility.HtmlDecode(Regex.Replace(text, "<[^>]+>", string.Empty)).Replace('\u00a0', ' ');
        text = Regex.Replace(text, @" *\n *", "\n");
        return Regex.Replace(text, @"\n{3,}", "\n\n").Trim();
    }
}
