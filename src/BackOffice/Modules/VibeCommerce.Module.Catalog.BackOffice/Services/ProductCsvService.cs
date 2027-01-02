using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using VibeCommerce.Infrastructure;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Infrastructure.Helpers;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Infrastructure.Web.SmartTable;
using VibeCommerce.Module.Catalog.BackOffice.ViewModels;
using VibeCommerce.Module.Catalog.Models;
using VibeCommerce.Module.Catalog.Services;
using VibeCommerce.Module.Core.BackOffice.Services;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Tax.Models;

namespace VibeCommerce.Module.Catalog.BackOffice.Services;

/// <summary>
/// Products as a CSV file: export, edit in a spreadsheet, preview, import. A row is matched by its Id, else by its SKU; a row
/// with neither match makes a new simple product. Only the columns present in the file change. Variants can be changed (SKU,
/// barcode, prices) but not made, and stock is never imported: it only changes through the inventory ledger.
/// </summary>
public interface IProductCsvService
{
    /// <summary>The products matching the grid filter, each followed by its variants (UTF-8 with a BOM for Excel).</summary>
    Task<byte[]> Export(SmartTableParam param);

    /// <summary>What importing the file would do; saves nothing.</summary>
    Task<ProductImportPreview> Preview(Stream file);

    /// <summary>Imports the file, all rows or none. Refused when a row has an error or the outcome is not the previewed one any more.</summary>
    Task<Result<ProductImportResult>> Import(Stream file, string fingerprint);
}

public class ProductCsvService(
    IRepository<Product> productRepository,
    IRepository<Category> categoryRepository,
    IRepository<Brand> brandRepository,
    IRepository<TaxClass> taxClassRepository,
    IRepository<ProductCategory> productCategoryRepository,
    IProductAdminService products,
    IProductService productService,
    IBackOfficeContext backOffice,
    IConfiguration configuration) : IProductCsvService
{
    public const int MaxRows = 5000;

    private const int MaxListedRows = 500;
    private const string CategorySeparator = " | ";
    private const string PathSeparator = " >> ";
    private const string DateFormat = "yyyy-MM-dd'T'HH:mm";

    // File columns. The names stay English in every language, so a file works in any store.
    private const string Id = "Id", Type = "Type", ParentId = "ParentId", Name = "Name", Slug = "Slug", Sku = "Sku", Gtin = "Gtin",
        Price = "Price", OldPrice = "OldPrice", SpecialPrice = "SpecialPrice", SpecialPriceStart = "SpecialPriceStart", SpecialPriceEnd = "SpecialPriceEnd",
        Published = "Published", AllowToOrder = "AllowToOrder", Featured = "Featured", BrandName = "Brand", Categories = "Categories", TaxClassName = "TaxClass",
        Weight = "WeightGrams", TrackStock = "TrackStock", Stock = "Stock", ShortDescription = "ShortDescription";

    private static readonly string[] Columns =
    [
        Id, Type, ParentId, Name, Slug, Sku, Gtin, Price, OldPrice, SpecialPrice, SpecialPriceStart, SpecialPriceEnd,
        Published, AllowToOrder, Featured, BrandName, Categories, TaxClassName, Weight, TrackStock, Stock, ShortDescription
    ];

    /// <summary>Shown for orientation, never imported.</summary>
    private static readonly string[] InfoColumns = [Id, Type, ParentId, Stock];

    /// <summary>A variant's other fields follow its product.</summary>
    private static readonly string[] VariantColumns = [Sku, Gtin, Price, OldPrice];

    private readonly IRepository<Product> _productRepository = productRepository;
    private readonly IRepository<Category> _categoryRepository = categoryRepository;
    private readonly IRepository<Brand> _brandRepository = brandRepository;
    private readonly IRepository<TaxClass> _taxClassRepository = taxClassRepository;
    private readonly IRepository<ProductCategory> _productCategoryRepository = productCategoryRepository;
    private readonly IProductAdminService _products = products;
    private readonly IProductService _productService = productService;
    private readonly IBackOfficeContext _backOffice = backOffice;
    private readonly IConfiguration _configuration = configuration;

    public async Task<byte[]> Export(SmartTableParam param)
    {
        var lookups = await LoadLookups();
        var ids = await _products.GetIds(param);
        List<IReadOnlyList<string>> rows = [Columns];
        foreach (var chunk in ids.Chunk(500))
        {
            var loaded = (await WithReferences().AsNoTracking().Where(x => chunk.Contains(x.Id)).ToListAsync()).ToDictionary(x => x.Id);
            var variants = (await WithReferences().AsNoTracking()
                    .Where(x => !x.IsDeleted && x.LinkedProductLinks.Any(l => l.LinkType == ProductLinkType.Super && chunk.Contains(l.ProductId)))
                    .ToListAsync())
                .ToLookup(x => ParentOf(x).Value);
            foreach (var product in chunk.Select(id => loaded[id]))
            {
                rows.Add(ToRow(product, lookups, variants[product.Id].Any()));
                rows.AddRange(variants[product.Id].OrderBy(x => x.Id).Select(x => ToRow(x, lookups, false)));
            }
        }

        return [.. Encoding.UTF8.GetPreamble(), .. Encoding.UTF8.GetBytes(Csv.Write(rows))];
    }

    public async Task<ProductImportPreview> Preview(Stream file)
    {
        var (plan, problem) = await Plan(file);
        if (problem != null)
        {
            return new ProductImportPreview(problem, null, 0, 0, 0, 0, 0, [], false, []);
        }

        return new ProductImportPreview(
            null,
            Fingerprint(plan),
            plan.Rows.Count,
            plan.Rows.Count(x => x.Action == "create"),
            plan.Rows.Count(x => x.Action == "update"),
            plan.Rows.Count(x => x.Action == "unchanged"),
            plan.Rows.Count(x => x.Action == "error"),
            plan.IgnoredColumns,
            plan.StockIgnored,
            [.. plan.Rows.Where(x => x.Action != "unchanged")
                .OrderBy(x => x.Action == "error" ? 0 : 1).ThenBy(x => x.Line)
                .Take(MaxListedRows)
                .Select(x => new ProductImportRow(x.Line, x.Action, x.Product?.Id, x.DisplayName, x.DisplaySku, [.. x.Changes], x.Errors))]);
    }

    public async Task<Result<ProductImportResult>> Import(Stream file, string fingerprint)
    {
        var (plan, problem) = await Plan(file);
        if (problem != null)
        {
            return Result.Fail<ProductImportResult>(problem);
        }

        if (plan.Rows.Any(x => x.Action == "error"))
        {
            return Result.Fail<ProductImportResult>("The file still has rows with errors, so nothing was imported.");
        }

        if (Fingerprint(plan) != fingerprint)
        {
            return Result.Fail<ProductImportResult>("Products changed after your preview. Look at the preview again.");
        }

        var user = await _backOffice.GetUser();
        List<Product> created = [.. plan.Rows.Where(x => x.Action == "create").Select(x => Apply(x, NewProduct(x, user), user))];
        List<Product> updated = [.. plan.Rows.Where(x => x.Action == "update").Select(x => Apply(x, x.Product, user))];
        await _productService.SaveAll([.. created, .. updated]);
        return Result.Ok(new ProductImportResult(created.Count, updated.Count));
    }

    // ----- Reading the file -----------------------------------------------------------------------------------------

    private sealed class Row
    {
        public int Line { get; init; }

        /// <summary>The store's product; null = a new one.</summary>
        public Product Product { get; set; }

        public string DisplayName { get; set; }

        public string DisplaySku { get; set; }

        public List<ProductImportChange> Changes { get; } = [];

        public List<ProductImportError> Errors { get; } = [];

        /// <summary>The value to save per changed column.</summary>
        public Dictionary<string, object> Values { get; } = [];

        public string Action => Errors.Count > 0 ? "error" : Product == null ? "create" : Changes.Count > 0 ? "update" : "unchanged";

        public T Value<T>(string column, T otherwise = default) => Values.TryGetValue(column, out var value) ? (T)value : otherwise;
    }

    private sealed record ImportPlan(List<Row> Rows, List<string> IgnoredColumns, bool StockIgnored);

    private sealed record Lookups(
        Dictionary<long, string> CategoryPaths,
        ILookup<string, long> CategoryIds,
        Dictionary<long, string> BrandNames,
        ILookup<string, long> Brands,
        Dictionary<long, string> TaxClassNames,
        ILookup<string, long> TaxClasses);

    private async Task<(ImportPlan Plan, string Problem)> Plan(Stream file)
    {
        string text;
        try
        {
            using var reader = new StreamReader(file, new UTF8Encoding(false, throwOnInvalidBytes: true), detectEncodingFromByteOrderMarks: true);
            text = await reader.ReadToEndAsync();
        }
        catch (DecoderFallbackException)
        {
            return (null, "The file is not UTF-8. In Excel, choose Save As > CSV UTF-8.");
        }

        if (text.StartsWith("PK", StringComparison.Ordinal) || text.Contains('\0'))
        {
            return (null, "This is not a CSV file. In Excel, choose Save As > CSV UTF-8.");
        }

        var delimiter = Csv.DetectDelimiter(text);
        List<(int Line, List<string> Cells)> lines;
        try
        {
            lines = Csv.Parse(text, delimiter);
        }
        catch (FormatException)
        {
            return (null, "The file has a quotation mark that is never closed, so it cannot be read.");
        }

        if (lines.Count < 2)
        {
            return (null, "The file has no product rows.");
        }

        if (lines.Count - 1 > MaxRows)
        {
            return (null, "The file has more than 5,000 rows. Split it and import each part.");
        }

        var header = lines[0].Cells.Select(x => x.Trim()).ToList();
        var index = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        for (var i = 0; i < header.Count; i++)
        {
            if (header[i].Length > 0 && !index.TryAdd(header[i], i))
            {
                return (null, "The file has two columns with the same name.");
            }
        }

        if (!index.ContainsKey(Id) && !index.ContainsKey(Sku))
        {
            return (null, "The file needs an Id or Sku column to tell which row is which product.");
        }

        var rows = lines.Skip(1).Select(x => (x.Line, Cells: new Cells(index, x.Cells, delimiter))).ToList();
        var lookups = await LoadLookups();
        var ids = rows.Select(x => long.TryParse(x.Cells[Id], NumberStyles.None, CultureInfo.InvariantCulture, out var id) ? id : 0).Where(x => x > 0).Distinct().ToList();
        var skus = rows.Select(x => x.Cells[Sku]?.ToLowerInvariant()).Where(x => !string.IsNullOrEmpty(x)).Distinct().ToList();
        var found = await WithReferences()
            .Where(x => !x.IsDeleted && (ids.Contains(x.Id) || (x.Sku != null && skus.Contains(x.Sku.ToLower()))))
            .ToListAsync();
        var byId = found.ToDictionary(x => x.Id);
        var bySku = found.Where(x => !string.IsNullOrEmpty(x.Sku)).ToLookup(x => x.Sku.Trim().ToLowerInvariant());

        var plan = new ImportPlan([], [.. header.Where(x => x.Length > 0 && !Columns.Contains(x, StringComparer.OrdinalIgnoreCase))], false);
        var seenProducts = new HashSet<long>();
        var stockIgnored = false;
        foreach (var (line, cells) in rows)
        {
            var row = new Row { Line = line, DisplayName = cells[Name], DisplaySku = cells[Sku] };
            plan.Rows.Add(row);
            Match(row, cells, byId, bySku);
            if (row.Product != null && !seenProducts.Add(row.Product.Id))
            {
                row.Errors.Add(new ProductImportError(Id, cells[Id], "This product is already on another row of the file."));
            }

            if (row.Errors.Count == 0)
            {
                Compare(row, cells, lookups);
                stockIgnored |= cells.Has(Stock) && !string.IsNullOrEmpty(cells[Stock]) && cells[Stock] != (row.Product == null ? "0" : StockText(row.Product));
            }

            row.DisplayName ??= row.Product?.Name;
            row.DisplaySku ??= row.Product?.Sku;
        }

        CheckSkus(plan.Rows, bySku);
        return (plan with { StockIgnored = stockIgnored }, null);
    }

    /// <summary>A line's cells by column name, trimmed; null = empty or the column is not in the file.</summary>
    private sealed class Cells(Dictionary<string, int> index, List<string> cells, char delimiter)
    {
        public char Delimiter { get; } = delimiter;

        public bool Has(string column) => index.ContainsKey(column);

        public string this[string column] =>
            index.TryGetValue(column, out var i) && i < cells.Count && Csv.Plain(cells[i].Trim()) is { Length: > 0 } value ? value : null;
    }

    private static void Match(Row row, Cells cells, Dictionary<long, Product> byId, ILookup<string, Product> bySku)
    {
        if (cells[Id] is { } idText)
        {
            if (long.TryParse(idText, NumberStyles.None, CultureInfo.InvariantCulture, out var id) && byId.TryGetValue(id, out var product))
            {
                row.Product = product;
            }
            else
            {
                row.Errors.Add(new ProductImportError(Id, idText, "No product has this Id. Leave Id empty to make a new one."));
            }

            return;
        }

        if (cells[Sku] is not { } sku)
        {
            row.Errors.Add(new ProductImportError(Sku, null, "The row needs an Id (existing product) or a SKU (new product)."));
            return;
        }

        var matches = bySku[sku.ToLowerInvariant()].ToList();
        if (matches.Count > 1)
        {
            row.Errors.Add(new ProductImportError(Sku, sku, "Several products have this SKU. Fill in the Id."));
        }

        row.Product = matches.FirstOrDefault();
    }

    /// <summary>Reads every importable cell and keeps what differs from the store.</summary>
    private void Compare(Row row, Cells cells, Lookups lookups)
    {
        var product = row.Product;
        var isVariant = product != null && ParentOf(product) != null;
        foreach (var column in Columns.Except(InfoColumns).Where(cells.Has))
        {
            var text = cells[column];
            if (isVariant && !VariantColumns.Contains(column))
            {
                if (text != null && column != Name)
                {
                    row.Errors.Add(new ProductImportError(column, text, "Only the SKU, barcode, price and old price of a variant can change; this column follows its product."));
                }
                else if (text != null && text != product.Name)
                {
                    row.Errors.Add(new ProductImportError(column, text, "Variant names cannot be changed by CSV."));
                }

                continue;
            }

            // An empty slug keeps the address (or takes it from the name of a new product): a product always has one.
            // An empty yes/no of a product that exists is left alone rather than read as "no".
            if (text == null && (column == Slug || (product != null && column is (Published or AllowToOrder or Featured or TrackStock))))
            {
                continue;
            }

            var error = Read(column, text, cells.Delimiter, lookups, out var value);
            if (error != null)
            {
                row.Errors.Add(new ProductImportError(column, text, error));
                continue;
            }

            var from = product == null ? null : Format(column, product, lookups);
            var to = Format(column, value, lookups);
            if (from != to)
            {
                row.Changes.Add(new ProductImportChange(column, from, to));
                row.Values[column] = value;
            }
        }

        if (product == null)
        {
            foreach (var column in new[] { Name, Price }.Where(x => cells[x] == null && row.Errors.All(e => e.Column != x)))
            {
                row.Errors.Add(new ProductImportError(column, null, "A new product needs a name, a SKU and a price."));
            }
        }

        var start = row.Values.TryGetValue(SpecialPriceStart, out var s) ? (DateTimeOffset?)s : product?.SpecialPriceStart;
        var end = row.Values.TryGetValue(SpecialPriceEnd, out var e) ? (DateTimeOffset?)e : product?.SpecialPriceEnd;
        if (start > end && (row.Values.ContainsKey(SpecialPriceStart) || row.Values.ContainsKey(SpecialPriceEnd)))
        {
            row.Errors.Add(new ProductImportError(SpecialPriceEnd, cells[SpecialPriceEnd], "The end date must be after the start date."));
        }
    }

    private string Read(string column, string text, char delimiter, Lookups lookups, out object value)
    {
        value = null;
        switch (column)
        {
            case Name:
                value = text;
                return text == null ? "The name cannot be empty." : text.Length > 450 ? "The text is longer than 450 characters." : null;

            case Slug:
                value = text.ToUrlFriendly();
                return text.Any(char.IsLetterOrDigit) ? null : "The page address needs letters or digits.";

            case Sku or Gtin:
                value = text;
                // Excel shows long codes as 8.93456E+12 and saves exactly that: the real digits are gone.
                return text != null && Regex.IsMatch(text, @"^\d([.,]\d+)?E\+\d+$", RegexOptions.IgnoreCase)
                        ? "Excel turned this code into a number. Format the column as Text and type the code again."
                    : text?.Length > 450 ? "The text is longer than 450 characters." : null;

            case ShortDescription:
                value = text?.ReplaceLineEndings("\n");
                return text?.Length > 450 ? "The text is longer than 450 characters." : null;

            case Price:
                return text == null ? "The price cannot be empty." : ReadMoney(text, delimiter, out value);

            case OldPrice or SpecialPrice:
                return text == null ? null : ReadMoney(text, delimiter, out value);

            case SpecialPriceStart or SpecialPriceEnd:
                if (text == null)
                {
                    return null;
                }

                if (!DateTime.TryParseExact(text, [DateFormat, "yyyy-MM-dd HH:mm", "yyyy-MM-dd"], CultureInfo.InvariantCulture, DateTimeStyles.None, out var local))
                {
                    return "Dates must look like 2027-01-31T09:00.";
                }

                value = (DateTimeOffset?)new DateTimeOffset(local, StoreTime.Zone.GetUtcOffset(local)).ToUniversalTime();
                return null;

            case Published or AllowToOrder or Featured or TrackStock:
                value = text?.ToLowerInvariant() switch
                {
                    "true" or "1" or "yes" or "x" or "có" => true,
                    "false" or "0" or "no" or "không" => false,
                    // Empty = the usual value of a new product: hidden until someone publishes it.
                    null => column is AllowToOrder or TrackStock,
                    _ => null
                };
                return value == null ? "Write TRUE or FALSE." : null;

            case Weight:
                if (text == null)
                {
                    return null;
                }

                if (!int.TryParse(text, NumberStyles.None, CultureInfo.InvariantCulture, out var grams) || grams > 1_000_000)
                {
                    return "The weight is in grams, from 0 to 1000000.";
                }

                value = grams == 0 ? null : (int?)grams;
                return null;

            case BrandName:
                return Lookup(lookups.Brands, text, "There is no such brand. Create it first.", out value);

            case TaxClassName:
                return Lookup(lookups.TaxClasses, text, "There is no such tax class.", out value);

            case Categories:
                var ids = new List<long>();
                foreach (var path in (text ?? "").Split('|', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries))
                {
                    var found = lookups.CategoryIds[CategoryKey(path)].ToList();
                    if (found.Count != 1)
                    {
                        return found.Count == 0 ? "There is no such category. Create it first." : "Several categories have this name. Write the full path, for example Vegetables >> Greens.";
                    }

                    ids.Add(found[0]);
                }

                value = ids.Distinct().Order().ToList();
                return null;

            default:
                throw new InvalidOperationException(column);
        }
    }

    private string ReadMoney(string text, char delimiter, out object value)
    {
        value = null;
        // "1.000" is a thousand to some and one to others: a price must not be guessed.
        var match = Regex.Match(text, @"^(\d{1,15})(?:([.,])(\d+))?$");
        var decimals = _configuration.GetValue("Global.CurrencyDecimalPlace", 2);
        if (!match.Success || match.Groups[3].Length > Math.Max(decimals, 2) || (match.Groups[2].Value == "," && delimiter == ','))
        {
            return "The price must be a number without thousands separators, for example 125000 or 12.50.";
        }

        var number = decimal.Parse(text.Replace(',', '.'), NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture);
        if (decimal.Round(number, decimals) != number)
        {
            return "The price has more decimals than the store's currency.";
        }

        value = (decimal?)number;
        return null;
    }

    private static string Lookup(ILookup<string, long> ids, string name, string missing, out object value)
    {
        value = null;
        if (name == null)
        {
            return null;
        }

        var found = ids[name.ToLowerInvariant()].ToList();
        if (found.Count != 1)
        {
            return found.Count == 0 ? missing : "Several items have this name.";
        }

        value = (long?)found[0];
        return null;
    }

    /// <summary>A SKU may not end up on two products: the next import could not tell them apart.</summary>
    private static void CheckSkus(List<Row> rows, ILookup<string, Product> bySku)
    {
        var taken = new Dictionary<string, Row>(StringComparer.OrdinalIgnoreCase);
        var releasing = rows.Where(x => x.Product != null && x.Values.ContainsKey(Sku)).Select(x => x.Product.Id).ToHashSet();
        foreach (var row in rows.Where(x => x.Errors.Count == 0 && x.Values.ContainsKey(Sku)))
        {
            var sku = row.Value<string>(Sku);
            if (sku == null)
            {
                continue;
            }

            if (!taken.TryAdd(sku, row) || bySku[sku.ToLowerInvariant()].Any(x => x.Id != row.Product?.Id && !releasing.Contains(x.Id)))
            {
                row.Errors.Add(new ProductImportError(Sku, sku, "This SKU already belongs to another product."));
            }
        }
    }

    // ----- Writing --------------------------------------------------------------------------------------------------

    /// <summary>A hidden product that can be ordered and is tracked in the inventory, unless its row says otherwise.</summary>
    private static Product NewProduct(Row row, User user) => new()
    {
        Slug = row.Value<string>(Name).ToUrlFriendly(),
        IsAllowToOrder = true,
        StockTrackingIsEnabled = true,
        IsVisibleIndividually = true,
        CreatedById = user.Id
    };

    private Product Apply(Row row, Product product, User user)
    {
        foreach (var (column, value) in row.Values)
        {
            switch (column)
            {
                case Name: product.Name = (string)value; break;
                case Slug: product.Slug = (string)value; break;
                case Sku: product.Sku = (string)value; break;
                case Gtin: product.Gtin = (string)value; break;
                case ShortDescription: product.ShortDescription = HtmlContent.SanitizeOrNull((string)value); break;
                case Price: product.Price = ((decimal?)value).Value; break;
                case OldPrice: product.OldPrice = (decimal?)value; break;
                case SpecialPrice: product.SpecialPrice = (decimal?)value; break;
                case SpecialPriceStart: product.SpecialPriceStart = (DateTimeOffset?)value; break;
                case SpecialPriceEnd: product.SpecialPriceEnd = (DateTimeOffset?)value; break;
                case Published: product.IsPublished = (bool)value; break;
                case AllowToOrder: product.IsAllowToOrder = (bool)value; break;
                case Featured: product.IsFeatured = (bool)value; break;
                case TrackStock: product.StockTrackingIsEnabled = (bool)value; break;
                case Weight: product.Weight = (int?)value; break;
                case BrandName: product.BrandId = (long?)value; break;
                case TaxClassName: product.TaxClassId = (long?)value; break;
                case Categories: SetCategories(product, (List<long>)value); break;
            }
        }

        // The same as in the product form: variants weigh and are tracked like their product.
        if (row.Values.ContainsKey(Weight) || row.Values.ContainsKey(TrackStock))
        {
            foreach (var variant in product.ProductLinks.Where(x => x.LinkType == ProductLinkType.Super).Select(x => x.LinkedProduct))
            {
                variant.Weight = product.Weight;
                variant.StockTrackingIsEnabled = product.StockTrackingIsEnabled;
            }
        }

        product.LatestUpdatedById = user.Id;
        product.LatestUpdatedOn = DateTimeOffset.UtcNow;
        if (product.Id == 0 || row.Values.Keys.Any(x => x is Price or OldPrice or SpecialPrice or SpecialPriceStart or SpecialPriceEnd))
        {
            product.PriceHistories.Add(new ProductPriceHistory
            {
                CreatedById = user.Id,
                Product = product,
                Price = product.Price,
                OldPrice = product.OldPrice,
                SpecialPrice = product.SpecialPrice,
                SpecialPriceStart = product.SpecialPriceStart,
                SpecialPriceEnd = product.SpecialPriceEnd
            });
        }

        return product;
    }

    private void SetCategories(Product product, List<long> ids)
    {
        foreach (var gone in product.Categories.Where(x => !ids.Contains(x.CategoryId)).ToList())
        {
            product.Categories.Remove(gone);
            _productCategoryRepository.Remove(gone);
        }

        foreach (var id in ids.Where(id => product.Categories.All(x => x.CategoryId != id)))
        {
            product.AddCategory(new ProductCategory { CategoryId = id });
        }
    }

    // ----- Products as text -----------------------------------------------------------------------------------------

    private IQueryable<Product> WithReferences() => _productRepository.Query()
        .Include(x => x.Categories)
        .Include(x => x.LinkedProductLinks)
        .Include(x => x.ProductLinks).ThenInclude(x => x.LinkedProduct)
        .AsSplitQuery();

    private static long? ParentOf(Product product) => product.LinkedProductLinks.FirstOrDefault(x => x.LinkType == ProductLinkType.Super)?.ProductId;

    private static IReadOnlyList<string> ToRow(Product product, Lookups lookups, bool hasVariants)
    {
        var parentId = ParentOf(product);
        return [.. Columns.Select(column => column switch
        {
            Id => product.Id.ToString(CultureInfo.InvariantCulture),
            Type => parentId != null ? "variant" : hasVariants ? "product-with-variants" : "product",
            ParentId => parentId?.ToString(CultureInfo.InvariantCulture),
            Stock => StockText(product),
            _ when parentId != null && column != Name && !VariantColumns.Contains(column) => null,
            _ => Csv.Safe(Format(column, product, lookups))
        })];
    }

    private static string StockText(Product product) => product.StockQuantity.ToString(CultureInfo.InvariantCulture);

    private static string Format(string column, Product product, Lookups lookups) => Format(column, column switch
    {
        Name => product.Name,
        Slug => product.Slug,
        Sku => product.Sku,
        Gtin => product.Gtin,
        ShortDescription => product.ShortDescription,
        Price => product.Price,
        OldPrice => product.OldPrice,
        SpecialPrice => product.SpecialPrice,
        SpecialPriceStart => product.SpecialPriceStart,
        SpecialPriceEnd => product.SpecialPriceEnd,
        Published => product.IsPublished,
        AllowToOrder => product.IsAllowToOrder,
        Featured => product.IsFeatured,
        TrackStock => product.StockTrackingIsEnabled,
        Weight => product.Weight,
        BrandName => product.BrandId,
        TaxClassName => product.TaxClassId,
        Categories => product.Categories.Select(x => x.CategoryId).Distinct().Order().ToList(),
        _ => throw new InvalidOperationException(column)
    }, lookups);

    /// <summary>One text per value, so "does it change?" and the exported file always agree.</summary>
    private static string Format(string column, object value, Lookups lookups)
    {
        var text = value switch
        {
            null => null,
            long id => (column == BrandName ? lookups.BrandNames : lookups.TaxClassNames).GetValueOrDefault(id),
            List<long> ids => string.Join(CategorySeparator, ids.Where(lookups.CategoryPaths.ContainsKey).Select(x => lookups.CategoryPaths[x])),
            decimal number => number.ToString("0.############", CultureInfo.InvariantCulture),
            DateTimeOffset date => date.ToStoreTime().ToString(DateFormat, CultureInfo.InvariantCulture),
            bool flag => flag ? "TRUE" : "FALSE",
            // Spreadsheets save a line break inside a cell as one character.
            string s => s.ReplaceLineEndings("\n").Trim(),
            _ => Convert.ToString(value, CultureInfo.InvariantCulture)
        };
        return string.IsNullOrEmpty(text) ? null : text;
    }

    private async Task<Lookups> LoadLookups()
    {
        var categories = (await _categoryRepository.Query().AsNoTracking().Where(x => !x.IsDeleted).Select(x => new { x.Id, x.ParentId, x.Name }).ToListAsync())
            .ToDictionary(x => x.Id);
        var paths = new Dictionary<long, string>();
        foreach (var category in categories.Values)
        {
            var names = new List<string>();
            var visited = new HashSet<long>();
            for (var current = category; current != null && visited.Add(current.Id); current = current.ParentId == null ? null : categories.GetValueOrDefault(current.ParentId.Value))
            {
                names.Insert(0, current.Name.Trim());
            }

            paths[category.Id] = string.Join(PathSeparator, names);
        }

        // A category is found by its full path, or by its own name when that is unique.
        var byKey = paths.Select(x => (Key: CategoryKey(x.Value), x.Key))
            .Concat(categories.Values.Select(x => (Key: CategoryKey(x.Name), x.Id)))
            .Distinct()
            .ToLookup(x => x.Item1, x => x.Item2);
        var brands = await _brandRepository.Query().AsNoTracking().Where(x => !x.IsDeleted).Select(x => new { x.Id, x.Name }).ToListAsync();
        var taxClasses = await _taxClassRepository.Query().AsNoTracking().Select(x => new { x.Id, x.Name }).ToListAsync();
        return new Lookups(
            paths,
            byKey,
            brands.ToDictionary(x => x.Id, x => x.Name),
            brands.ToLookup(x => x.Name.Trim().ToLowerInvariant(), x => x.Id),
            taxClasses.ToDictionary(x => x.Id, x => x.Name),
            taxClasses.ToLookup(x => x.Name.Trim().ToLowerInvariant(), x => x.Id));
    }

    private static string CategoryKey(string path) =>
        string.Join(PathSeparator, path.Split(">>", StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries)).ToLowerInvariant();

    /// <summary>Everything the import would do, hashed: the same file on changed products gives another one.</summary>
    private static string Fingerprint(ImportPlan plan)
    {
        var text = new StringBuilder();
        foreach (var row in plan.Rows)
        {
            text.Append(row.Line).Append('|').Append(row.Action).Append('|').Append(row.Product?.Id).Append('\n');
            foreach (var change in row.Changes)
            {
                text.Append(change.Column).Append('\u0001').Append(change.From).Append('\u0001').Append(change.To).Append('\u0002');
            }
        }

        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(text.ToString())));
    }
}
