using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.Localization;
using VibeCommerce.Infrastructure.Templates;
using VibeCommerce.Module.Core.Emails;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Inventory.Templates;

namespace VibeCommerce.Module.Inventory.Services;

/// <summary>A product as it was when it came back in stock. Addresses are absolute.</summary>
public sealed record BackInStockEmailData(string ProductName, decimal Price, EmailCurrency Currency, string ProductUrl, string ThumbnailUrl);

public class BackInStockEmailTemplate(ITemplateRenderer renderer, IStringLocalizerFactory localizerFactory) : EmailTemplate<BackInStockEmailData>
{
    private readonly ITemplateRenderer _renderer = renderer;
    private readonly IStringLocalizer _localizer = localizerFactory.Create(null);

    public override string Type => EmailTypes.BackInStock;

    protected override async Task<EmailContent> Render(EmailJob job, BackInStockEmailData data, CancellationToken cancellationToken) =>
        new(_localizer["{0} is back in stock", data.ProductName],
            await _renderer.RenderAsync<ProductBackInStockEmail>(new Dictionary<string, object> { [nameof(ProductBackInStockEmail.Data)] = data }));
}

/// <summary>What the daily check found, at most <see cref="MaxRows"/> of each list.</summary>
public sealed record StockAlertEmailData(int LowStockCount, int IssueCount, IReadOnlyList<StockAlertItem> LowStock, IReadOnlyList<StockAlertIssue> Issues)
{
    public const int MaxRows = 200;

    public static StockAlertEmailData From(IList<LowStockItem> lowStock, IList<InventoryIssue> issues) => new(lowStock.Count, issues.Count,
        [.. lowStock.Take(MaxRows).Select(x => new StockAlertItem($"{x.ProductName} {x.Sku}".Trim(), x.WarehouseName, x.Available, x.MinQuantity))],
        [.. issues.Take(MaxRows).Select(x => new StockAlertIssue(x.OrderId, x.ProductName + (x.WarehouseName == null ? "" : " – " + x.WarehouseName),
            x.MessageFormat, [.. x.MessageArgs.Select(a => a?.ToString())]))]);
}

public sealed record StockAlertItem(string Product, string Warehouse, int Available, int MinQuantity);

/// <param name="MessageFormat">UI-string key.</param>
public sealed record StockAlertIssue(long? OrderId, string Product, string MessageFormat, IReadOnlyList<string> MessageArgs);

public class StockAlertEmailTemplate(ITemplateRenderer renderer, IStringLocalizerFactory localizerFactory) : EmailTemplate<StockAlertEmailData>
{
    private readonly ITemplateRenderer _renderer = renderer;
    private readonly IStringLocalizer _localizer = localizerFactory.Create(null);

    public override string Type => EmailTypes.StockAlert;

    protected override async Task<EmailContent> Render(EmailJob job, StockAlertEmailData data, CancellationToken cancellationToken) =>
        new(_localizer["Stock alert: {0} low in stock, {1} to check", data.LowStockCount, data.IssueCount],
            await _renderer.RenderAsync<StockAlertEmail>(new Dictionary<string, object> { [nameof(StockAlertEmail.Data)] = data }));
}
