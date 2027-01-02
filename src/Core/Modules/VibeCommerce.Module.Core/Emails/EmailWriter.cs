using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Localization;
using VibeCommerce.Infrastructure.Templates;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Core.Templates;

namespace VibeCommerce.Module.Core.Emails;

/// <summary>The store's currency when an email was queued, so its amounts stay what the customer agreed to.</summary>
public sealed record EmailCurrency(string Culture, int Decimals)
{
    public static EmailCurrency Read(IConfiguration configuration) =>
        new(configuration["Global.CurrencyCulture"], configuration.GetValue("Global.CurrencyDecimalPlace", 0));

    public string Format(decimal amount) => amount.ToString($"C{Decimals}", new CultureInfo(Culture));
}

/// <summary>Writes short emails with <see cref="NoticeEmail"/>; every value is encoded.</summary>
public class EmailWriter(ITemplateRenderer renderer, IStringLocalizerFactory localizerFactory)
{
    private readonly ITemplateRenderer _renderer = renderer;
    private readonly IStringLocalizer _localizer = localizerFactory.Create(null);

    /// <summary>Renders <paramref name="template"/> in the job's language; the caller's stays as it is.</summary>
    public static async Task<EmailContent> Write(IEmailTemplate template, EmailJob job, CancellationToken cancellationToken = default)
    {
        var (culture, uiCulture) = (CultureInfo.CurrentCulture, CultureInfo.CurrentUICulture);
        try
        {
            CultureInfo.CurrentCulture = CultureInfo.CurrentUICulture = CultureInfo.GetCultureInfo(job.Locale);
            return await template.Render(job, cancellationToken);
        }
        finally
        {
            (CultureInfo.CurrentCulture, CultureInfo.CurrentUICulture) = (culture, uiCulture);
        }
    }

    /// <param name="name">Whom it greets; null = no greeting.</param>
    /// <param name="rows">Rows without a value are left out.</param>
    public async Task<EmailContent> Notice(string subject, string name, IEnumerable<string> paragraphs, IEnumerable<(string Label, string Value)> rows = null,
        string linkUrl = null, string linkText = null, IEnumerable<string> footer = null)
    {
        var html = await _renderer.RenderAsync<NoticeEmail>(new Dictionary<string, object>
        {
            [nameof(NoticeEmail.Title)] = subject,
            [nameof(NoticeEmail.Greeting)] = string.IsNullOrWhiteSpace(name) ? null : _localizer["Hello {0},", name].Value,
            [nameof(NoticeEmail.Paragraphs)] = paragraphs.Where(x => !string.IsNullOrWhiteSpace(x)).ToList(),
            [nameof(NoticeEmail.Rows)] = (rows ?? []).Where(x => !string.IsNullOrWhiteSpace(x.Value)).ToList(),
            [nameof(NoticeEmail.LinkUrl)] = linkUrl,
            [nameof(NoticeEmail.LinkText)] = linkText,
            [nameof(NoticeEmail.Footer)] = (footer ?? []).ToList()
        });
        return new EmailContent(subject, html);
    }
}
