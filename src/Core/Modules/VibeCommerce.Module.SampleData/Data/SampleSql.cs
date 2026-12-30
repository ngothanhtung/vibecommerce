using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using VibeCommerce.Infrastructure.Json;
using VibeCommerce.Module.Core.Data;

namespace VibeCommerce.Module.SampleData.Data;

/// <summary>Puts the sample scripts in another language.</summary>
public static partial class SampleSql
{
    /// <summary>
    /// Replaces every text literal of a statement that <paramref name="translations"/> knows (whole literals only, so
    /// the SQL around them never changes).
    /// </summary>
    public static string Translate(string statement, IReadOnlyDictionary<string, string> translations) =>
        translations.Count == 0
            ? statement
            : Literal().Replace(statement, match =>
                translations.TryGetValue(match.Groups[1].Value.Replace("''", "'"), out var text) ? $"'{text.Replace("'", "''")}'" : match.Value);

    /// <summary>Tables whose texts the storefronts translate: entity type and translatable columns.</summary>
    private static readonly Dictionary<string, (string EntityType, string[] Columns)> TranslatedTables = new()
    {
        ["t_vibecommerce_catalog_products"] = ("Product", ["Name", "ShortDescription", "Description", "Specification"]),
        ["t_vibecommerce_catalog_categories"] = ("Category", ["Name", "Description"]),
        ["t_vibecommerce_catalog_brands"] = ("Brand", ["Name", "Description"]),
        ["t_vibecommerce_cms_pages"] = ("Page", ["Name", "Body"]),
        ["t_vibecommerce_cms_menu_items"] = ("MenuItem", ["Name"]),
        ["t_vibecommerce_core_widget_instances"] = ("WidgetInstance", ["Name", "HtmlData"])
    };

    /// <summary>
    /// The statements that add the texts of one script line in the store's other languages: content translations of
    /// the record, and UI strings for the texts inside a widget's data (captions go through the string localizer).
    /// Languages switched off when the script runs get nothing. Empty for a line without translatable text.
    /// </summary>
    /// <param name="statement">A line of the script, in Vietnamese.</param>
    /// <param name="main">Texts of the store's default language (the records are written in it).</param>
    /// <param name="others">Texts per other language id; Vietnamese has an empty map.</param>
    public static IEnumerable<string> ContentTranslations(string statement, IReadOnlyDictionary<string, string> main,
        IReadOnlyDictionary<string, IReadOnlyDictionary<string, string>> others)
    {
        var insert = Insert().Match(statement);
        if (!insert.Success || !TranslatedTables.TryGetValue(insert.Groups["table"].Value, out var table))
        {
            yield break;
        }

        var columns = insert.Groups["columns"].Value.Split(", ").Select(x => x.Trim('"')).ToList();
        var values = Value().Matches(insert.Groups["values"].Value).Select(x => x.Value.Trim()).ToList();
        if (columns.Count != values.Count)
        {
            throw new FormatException($"Sample data: {values.Count} values for {columns.Count} columns in {insert.Groups["table"].Value}.");
        }

        var id = long.Parse(values[columns.IndexOf("Id")]);
        foreach (var (culture, texts) in others)
        {
            foreach (var column in table.Columns)
            {
                if (Text(column) is { } text && In(texts, text) is var translated && translated != In(main, text))
                {
                    yield return "INSERT INTO \"t_vibecommerce_localization_localized_content_properties\" (\"EntityId\", \"EntityType\", \"CultureId\", \"ProperyName\", \"Value\") "
                        + $"SELECT {id}, '{table.EntityType}', \"Id\", '{column}', {Quote(translated)} FROM \"t_vibecommerce_localization_cultures\" WHERE \"Id\" = {Quote(culture)} AND \"IsEnabled\";";
                }
            }

            if (Text("Data") is { } data)
            {
                foreach (var (key, translated) in TextPairs(Json(In(main, data)), Json(In(texts, data))))
                {
                    // A row that only repeats its key was registered by the localizer; anything else was typed by an admin.
                    yield return "INSERT INTO \"t_vibecommerce_localization_resources\" AS r (\"Key\", \"Value\", \"CultureId\") "
                        + $"SELECT {QuoteJsonText(key)}, {QuoteJsonText(translated)}, \"Id\" FROM \"t_vibecommerce_localization_cultures\" WHERE \"Id\" = {Quote(culture)} AND \"IsEnabled\" "
                        + "ON CONFLICT (\"CultureId\", \"Key\") DO UPDATE SET \"Value\" = EXCLUDED.\"Value\" WHERE r.\"Value\" = r.\"Key\";";
                }
            }
        }

        string Text(string column) =>
            columns.IndexOf(column) is >= 0 and var index && values[index].StartsWith('\'') ? values[index][1..^1].Replace("''", "'") : null;
    }

    /// <summary>
    /// The statements that put a loaded set, written in VND, in the store's currency: shelf prices rounded to its price
    /// step (whole units when the store shows no decimals), stock costs to the 4 decimals of their columns.
    /// </summary>
    /// <param name="amounts">Settings holding an amount, already converted (<see cref="StoreCurrency.ConvertSettings"/>).</param>
    public static IEnumerable<string> InCurrency(StoreCurrency currency, int decimals, IReadOnlyDictionary<string, string> amounts)
    {
        foreach (var (key, value) in amounts)
        {
            yield return Setting(key, value);
        }

        yield return Setting(StoreCurrency.CultureKey, currency.Culture);
        yield return Setting(StoreCurrency.DecimalPlacesKey, decimals.ToString(CultureInfo.InvariantCulture));
        if (currency == StoreCurrency.Vnd)
        {
            yield break; // the prices of the scripts
        }

        var rate = currency.VndRate.ToString(CultureInfo.InvariantCulture);
        var step = (decimals == 0 ? Math.Max(1, currency.PriceStep) : currency.PriceStep).ToString(CultureInfo.InvariantCulture);
        foreach (var table in new[] { "catalog_products", "catalog_product_price_histories" })
        {
            yield return Update(table, ["Price", "OldPrice", "SpecialPrice"],
                x => $"CASE WHEN {x} > 0 THEN GREATEST(ROUND({x} / {rate} / {step}), 1) * {step} ELSE {x} END");
        }

        // Rounding can close a small gap: no "sale" at the regular price.
        yield return "UPDATE \"t_vibecommerce_catalog_products\" SET \"OldPrice\" = CASE WHEN \"OldPrice\" > \"Price\" THEN \"OldPrice\" END, \"SpecialPrice\" = CASE WHEN \"SpecialPrice\" < \"Price\" THEN \"SpecialPrice\" END;";

        foreach (var (table, columns) in new (string, string[])[]
        {
            ("inventory_stocks", ["AverageCost"]),
            ("inventory_stock_movements", ["UnitCost", "Value", "AverageCostAfter"]),
            ("inventory_stock_document_items", ["UnitCost"]),
            ("inventory_stock_count_items", ["UnitCost"])
        })
        {
            yield return Update(table, columns, x => $"ROUND({x} / {rate}, 4)");
        }

        static string Update(string table, string[] columns, Func<string, string> value) =>
            $"UPDATE \"t_vibecommerce_{table}\" SET {string.Join(", ", columns.Select(x => $"\"{x}\" = {value($"\"{x}\"")}"))};";

        static string Setting(string key, string value) =>
            $"UPDATE \"t_vibecommerce_core_app_settings\" SET \"Value\" = {Quote(value)} WHERE \"Id\" = {Quote(key)};";
    }

    private static string In(IReadOnlyDictionary<string, string> texts, string text) => texts.GetValueOrDefault(text, text);

    private static string Quote(string text) => $"'{text.Replace("'", "''")}'";

    /// <summary>Braces are doubled in the scripts (ExecuteSqlRaw), so they are in the literals taken from them.</summary>
    private static JsonNode Json(string data) => JsonNode.Parse(data.Replace("{{", "{").Replace("}}", "}"));

    private static string QuoteJsonText(string text) => Quote(text.Replace("{", "{{").Replace("}", "}}"));

    /// <summary>The texts that differ between two languages of the same widget data; URLs are not texts.</summary>
    private static IEnumerable<(string Key, string Translated)> TextPairs(JsonNode main, JsonNode other) => (main, other) switch
    {
        (JsonArray a, JsonArray b) => a.Zip(b).SelectMany(x => TextPairs(x.First, x.Second)),
        (JsonObject a, JsonObject b) => a.SelectMany(x => TextPairs(x.Value, b[x.Key])),
        (JsonValue a, JsonValue b) when a.Text() is { Length: > 0 } key && !key.StartsWith('/') && b.Text() is var text && text != key => [(key, text)],
        _ => []
    };

    [GeneratedRegex("'((?:[^']|'')*)'")]
    private static partial Regex Literal();

    [GeneratedRegex("^INSERT INTO \"(?<table>\\w+)\" \\((?<columns>[^)]*)\\) VALUES \\((?<values>.*)\\);$")]
    private static partial Regex Insert();

    [GeneratedRegex("'(?:[^']|'')*'|[^,'\\s][^,']*")]
    private static partial Regex Value();
}
