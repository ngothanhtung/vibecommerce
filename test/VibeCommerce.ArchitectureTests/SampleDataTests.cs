using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using VibeCommerce.Infrastructure.Modules;
using VibeCommerce.Module.SampleData.Data;
using VibeCommerce.Module.SampleData.Services;
using Xunit;

namespace VibeCommerce.ArchitectureTests;

/// <summary>The sample sets load in the store's default language (Translations/*.json, generated with the scripts).</summary>
public class SampleDataTests
{
    private static string Set(string name) => Path.Combine(SampleDataService.SampleContentRoot, name);

    [Theory]
    [InlineData("GreenStore")]
    [InlineData("FashionStore")]
    [InlineData("BeautyStore")]
    [InlineData("HomeStore")]
    [InlineData("ElectroStore")]
    [InlineData("Restaurant")]
    public void Every_set_has_up_to_date_translations(string set)
    {
        var script = File.ReadAllLines(Path.Combine(Set(set), "ResetToSampleData_Postgres.sql"));
        foreach (var culture in new[] { "en-US", "ja-JP", "ko-KR" })
        {
            var translations = SampleDataService.ReadTranslations(Set(set), culture);
            Assert.NotEmpty(translations);

            // A text that is no longer in the script means build_sample_data.py was not run again.
            var all = string.Join('\n', script);
            Assert.All(translations.Keys, key => Assert.Contains($"'{key.Replace("'", "''")}'", all));

            // Two records of a set never share a URL.
            var slugs = script.Where(x => x.StartsWith("INSERT INTO \"t_vibecommerce_core_entities\"", StringComparison.Ordinal))
                .Select(x => SampleSql.Translate(x, translations).Split('\'')[1]).ToList();
            Assert.NotEmpty(slugs);
            Assert.Equal(slugs.Count, slugs.Distinct().Count());
        }
    }

    [Fact]
    public void Vietnamese_stores_keep_the_script_and_unknown_languages_get_English()
    {
        Assert.Empty(SampleDataService.ReadTranslations(Set("GreenStore"), "vi-VN"));
        Assert.Equal("Vegetables", SampleDataService.ReadTranslations(Set("GreenStore"), "en-GB")["Rau củ"]);
        Assert.Equal("Vegetables", SampleDataService.ReadTranslations(Set("GreenStore"), "fr-FR")["Rau củ"]);
        Assert.Equal("野菜", SampleDataService.ReadTranslations(Set("GreenStore"), "ja-JP")["Rau củ"]);
    }

    [Fact]
    public void Only_whole_literals_are_translated_and_quotes_stay_escaped()
    {
        var texts = new Dictionary<string, string> { ["Áo nữ"] = "Women's tops", ["it's"] = "c'est" };
        Assert.Equal("VALUES (1, 'Women''s tops', 'Áo nữ đẹp', 'c''est', '')", SampleSql.Translate("VALUES (1, 'Áo nữ', 'Áo nữ đẹp', 'it''s', '')", texts));
    }

    [Theory]
    [InlineData("GreenStore")]
    [InlineData("FashionStore")]
    [InlineData("BeautyStore")]
    [InlineData("HomeStore")]
    [InlineData("ElectroStore")]
    [InlineData("Restaurant")]
    public void Records_get_content_translations_in_the_other_languages(string set)
    {
        var script = File.ReadAllLines(Path.Combine(Set(set), "ResetToSampleData_Postgres.sql"));
        foreach (var main in SampleDataService.Cultures)
        {
            var others = SampleDataService.Cultures.Where(x => x != main).ToDictionary(x => x, x => SampleDataService.ReadTranslations(Set(set), x));
            var texts = SampleDataService.ReadTranslations(Set(set), main);
            var rows = script.SelectMany(x => SampleSql.ContentTranslations(x, texts, others)).ToList();
            foreach (var culture in others.Keys)
            {
                foreach (var type in new[] { "Product", "Category", "Page", "WidgetInstance" })
                {
                    Assert.Contains(rows, x => x.Contains($", '{type}', ", StringComparison.Ordinal) && x.EndsWith($"= '{culture}' AND \"IsEnabled\";", StringComparison.Ordinal));
                }

                Assert.Contains(rows, x => x.Contains("localization_resources", StringComparison.Ordinal) && x.Contains($"= '{culture}' AND \"IsEnabled\" ON", StringComparison.Ordinal));
            }
        }
    }

    [Fact]
    public void Content_translations_keep_quotes_and_skip_equal_texts()
    {
        const string Line = "INSERT INTO \"t_vibecommerce_catalog_categories\" (\"Id\", \"Name\", \"Slug\", \"Description\") VALUES (7, 'Áo nữ, váy', 'ao-nu', 'Mộc');";
        var en = new Dictionary<string, string> { ["Áo nữ, váy"] = "Women's tops" };
        var rows = SampleSql.ContentTranslations(Line, new Dictionary<string, string>(), new Dictionary<string, IReadOnlyDictionary<string, string>> { ["en-US"] = en }).ToList();
        Assert.Contains("SELECT 7, 'Category', \"Id\", 'Name', 'Women''s tops' FROM", Assert.Single(rows));
    }

    [Fact]
    public void A_theme_shows_the_picture_of_the_store_language()
    {
        var theme = new ThemeInfo { ThumbnailUrl = "/_content/X.Y/thumbnail.webp", ThumbnailLanguages = ["ja"] };
        Assert.Equal("/_content/X.Y/thumbnail.ja.webp", theme.ThumbnailUrlFor("ja-JP"));
        Assert.Equal("/_content/X.Y/thumbnail.webp", theme.ThumbnailUrlFor("en-US"));
        Assert.Equal("/_content/X.Y/thumbnail.webp", theme.ThumbnailUrlFor(null));
    }

    [Theory]
    [InlineData("GreenStore")]
    [InlineData("FashionStore")]
    [InlineData("BeautyStore")]
    [InlineData("HomeStore")]
    [InlineData("ElectroStore")]
    [InlineData("Vibe")]
    public void Every_theme_ships_the_pictures_it_declares(string name)
    {
        var root = new DirectoryInfo(AppContext.BaseDirectory);
        while (root != null && !File.Exists(Path.Combine(root.FullName, "VibeCommerce.sln")))
        {
            root = root.Parent;
        }

        var folder = Path.Combine(root!.FullName, "src", "FrontStoreWeb", "Themes", $"VibeCommerce.Theme.{name}");
        using var manifest = System.Text.Json.JsonDocument.Parse(File.ReadAllText(Path.Combine(folder, "module.json")));
        var theme = manifest.RootElement.GetProperty("theme");
        var info = new ThemeInfo
        {
            ThumbnailUrl = "/" + theme.GetProperty("thumbnail").GetString(),
            ThumbnailLanguages = [.. theme.GetProperty("thumbnailLanguages").EnumerateArray().Select(x => x.GetString())]
        };
        Assert.All(new[] { "en-US", "vi-VN", "ja-JP", "ko-KR" }, culture => Assert.True(File.Exists(folder + "/wwwroot" + info.ThumbnailUrlFor(culture)), culture));
    }
}
