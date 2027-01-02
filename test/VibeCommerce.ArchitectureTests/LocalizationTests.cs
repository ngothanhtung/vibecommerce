using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Text.Json;
using System.Text.RegularExpressions;
using VibeCommerce.Hosting;
using VibeCommerce.Infrastructure;
using VibeCommerce.Infrastructure.Localization;
using VibeCommerce.Module.Core.BackOffice.Security;
using VibeCommerce.Module.Localization;
using VibeCommerce.Module.Pos.Security;
using VibeCommerce.Module.Pos.Services;
using Xunit;

namespace VibeCommerce.ArchitectureTests;

public class LocalizationTests
{
    private static readonly string RepoRoot = FindRepoRoot();

    /// <summary>Texts of the back office that are kept in Vietnamese (the admin shows them as they are saved).</summary>
    private static readonly HashSet<string> KeptInVietnamese =
    [
        // Values read from a CSV file
        "có", "không",
        // Notes stored with an order, a shipment or a stock movement, or sent to the carrier
        "Sửa sản phẩm: ", "Sửa sản phẩm trong đơn", "bỏ {0} × {1}", "thêm {0} × {1}", "Tổng tiền: {0} → {1}",
        "Bỏ phân công người giao hàng", "Giao cho người giao hàng {0}", "Shop huỷ: không xuất được hàng khỏi kho",
        "Huỷ phiếu: {0}", "Đếm được {0}, sổ sách lúc bắt đầu {1}"
    ];

    /// <summary>English sentences of the back office that the admin app does not show.</summary>
    private static readonly HashSet<string> NotAdminMessages =
    [
        // Answers to other software that calls the API with a key
        "Unknown, expired or disabled API key.", "The API key is wrong, expired or deleted.", "The API key does not have this permission.",
        // Emails (Module.Localization translates them) and the log
        "The store's email settings work.", "The link is valid for one day.", "The test email could not be sent."
    ];

    [Theory]
    [InlineData("vi-VN")]
    [InlineData("ja-JP")]
    [InlineData("ko-KR")]
    public void BundledTranslationsCoverEveryLiteralKeyInCode(string culture)
    {
        var strings = LocalizationSeed.LoadBundled()[culture];
        var key = new Regex(@"(?:Localizer|_localizer|\bL)\[\s*""((?:[^""\\]|\\.)*)""", RegexOptions.Compiled);
        var missing = new SortedSet<string>();
        foreach (var file in Directory.EnumerateFiles(Path.Combine(RepoRoot, "src"), "*.*", SearchOption.AllDirectories)
                     .Where(f => f.EndsWith(".cshtml") || f.EndsWith(".cs") || f.EndsWith(".razor"))
                     .Where(f => !f.Contains($"{Path.DirectorySeparatorChar}obj{Path.DirectorySeparatorChar}") && !f.Contains($"{Path.DirectorySeparatorChar}bin{Path.DirectorySeparatorChar}") && !f.Contains("node_modules")))
        {
            foreach (Match m in key.Matches(File.ReadAllText(file)))
            {
                var k = m.Groups[1].Value.Replace("\\\"", "\"");
                if (!strings.ContainsKey(k))
                {
                    missing.Add($"{k}  ({Path.GetRelativePath(RepoRoot, file)})");
                }
            }
        }

        Assert.True(missing.Count == 0, $"UI strings without a translation in Module.Localization/Resources/{culture}.json:\n" + string.Join("\n", missing));
    }

    /// <summary>
    /// The back office writes its messages in English and the admin app looks them up in its own translations. A name or a
    /// number inside a message is {0}, {1}… in the key.
    /// </summary>
    [Theory]
    [InlineData("vi")]
    [InlineData("ja")]
    [InlineData("ko")]
    public void AdminTranslationsCoverEveryBackOfficeMessage(string language)
    {
        var strings = AppTranslations("BackOfficeWeb", language);
        var messages = BackOfficeTexts().Where(x => IsSentence(x.Text) && !NotAdminMessages.Contains(x.Text)).ToList();
        var missing = messages.Where(x => string.IsNullOrWhiteSpace(strings.GetValueOrDefault(x.Text))).Select(x => $"{x.Text}  ({x.File})").Distinct().Order().ToList();

        Assert.True(messages.Count > 100, $"Only {messages.Count} messages found: is the scan still reading the back office modules?");
        Assert.True(missing.Count == 0, $"Back office messages without a translation in src/BackOfficeWeb/src/locales/{language}.json:\n" + string.Join("\n", missing));
    }

    [Fact]
    public void BackOfficeMessagesAreWrittenInEnglish()
    {
        var vietnamese = new Regex("[à-ỹđ]");
        var wrong = BackOfficeTexts().Where(x => vietnamese.IsMatch(x.Text.ToLowerInvariant()) && !KeptInVietnamese.Contains(x.Text)).Select(x => $"{x.Text}  ({x.File})").ToList();

        Assert.True(wrong.Count == 0, "Write messages in English and add the Vietnamese to src/BackOfficeWeb/src/locales/vi.json:\n" + string.Join("\n", wrong));
    }

    [Theory]
    [InlineData("vi")]
    [InlineData("ja")]
    [InlineData("ko")]
    public void AdminTranslationsCoverEveryPermission(string language)
    {
        var strings = AppTranslations("BackOfficeWeb", language);
        var missing = new StandardPermissionProvider().Permissions.Concat(new PosPermissionProvider().Permissions)
            .SelectMany(x => new[] { x.Group, x.Label }).Distinct().Where(x => string.IsNullOrWhiteSpace(strings.GetValueOrDefault(x))).ToList();

        Assert.True(missing.Count == 0, $"Permissions without a translation in src/BackOfficeWeb/src/locales/{language}.json:\n" + string.Join("\n", missing));
    }

    [Fact]
    public void CashRegisterAppTranslatesEveryPosError()
    {
        var strings = AppTranslations("FrontStorePos", "vi");
        var codes = typeof(PosErrors).GetFields(BindingFlags.Public | BindingFlags.Static).Where(x => x.IsLiteral && x.FieldType == typeof(string)).Select(x => (string)x.GetRawConstantValue()).Where(PosErrors.IsKnown).ToList();
        var missing = codes.Select(PosErrors.Describe).Where(x => string.IsNullOrWhiteSpace(strings.GetValueOrDefault(x))).ToList();

        Assert.True(codes.Count > 10, $"Only {codes.Count} POS errors found");
        Assert.True(missing.Count == 0, "POS errors without a translation in src/FrontStorePos/src/locales/vi.json:\n" + string.Join("\n", missing));
    }

    private static Dictionary<string, string> AppTranslations(string app, string language) =>
        JsonSerializer.Deserialize<Dictionary<string, string>>(File.ReadAllText(Path.Combine(RepoRoot, "src", app, "src", "locales", $"{language}.json")));

    private static bool IsSentence(string text) => Regex.IsMatch(text, @"^[A-Z“].* .*[.!?…]$", RegexOptions.Singleline);

    /// <summary>Every string literal of the back office modules; the holes of interpolated ones are numbered.</summary>
    private static List<(string Text, string File)> BackOfficeTexts()
    {
        // Comments and character literals are matched first, so that a quote inside them does not start a string.
        var token = new Regex(@"//[^\n]*|/\*.*?\*/|'(?:\\.|[^'\\\n])+'|(?<interpolated>\$)?""(?<text>(?:\\.|[^""\\\n])*)""", RegexOptions.Singleline);
        List<(string, string)> texts = [];
        foreach (var file in new[] { "BackOffice", "BackOfficeApi" }
                     .SelectMany(layer => Directory.EnumerateFiles(Path.Combine(RepoRoot, "src", layer, "Modules"), "*.cs", SearchOption.AllDirectories))
                     .Where(f => !f.Contains($"{Path.DirectorySeparatorChar}obj{Path.DirectorySeparatorChar}") && !f.Contains($"{Path.DirectorySeparatorChar}bin{Path.DirectorySeparatorChar}")))
        {
            foreach (Match m in token.Matches(File.ReadAllText(file)))
            {
                if (m.Groups["text"].Success)
                {
                    var text = m.Groups["text"].Value.Replace("\\\"", "\"");
                    texts.Add((m.Groups["interpolated"].Success ? NumberHoles(text) : text, Path.GetRelativePath(RepoRoot, file)));
                }
            }
        }

        return texts;
    }

    private static string NumberHoles(string text)
    {
        var holes = 0;
        // A hole may hold braces of its own (a property pattern, a nested format).
        return Regex.Replace(text, @"\{(?>[^{}]+|(?<open>\{)|(?<-open>\}))*(?(open)(?!))\}", _ => $"{{{holes++}}}");
    }

    [Fact]
    public void BundledTranslationsKeepPlaceholders()
    {
        var placeholder = new Regex(@"\{\d+\}");
        foreach (var (culture, strings) in LocalizationSeed.LoadBundled())
        {
            foreach (var (k, v) in strings)
            {
                var expected = placeholder.Matches(k).Select(m => m.Value).OrderBy(x => x);
                var actual = placeholder.Matches(v).Select(m => m.Value).OrderBy(x => x);
                Assert.True(expected.SequenceEqual(actual), $"{culture}: \"{k}\" -> \"{v}\" changes the {{n}} placeholders");
            }
        }
    }

    [Theory]
    [InlineData("en-US", new[] { "vi-VN", "en-US" }, "en")]
    [InlineData("en-US", new[] { "vi-VN", "en-US", "en-GB" }, "en-us")]
    [InlineData("fr-FR", new[] { "vi-VN", "fr-FR" }, "fr")]
    public void PrefixIsTwoLettersUnlessShared(string culture, string[] enabled, string expected)
    {
        Assert.Equal(expected, CulturePrefix.For(culture, enabled));
    }

    [Fact]
    public void PrefixMatchingAndPaths()
    {
        var enabled = new[] { "vi-VN", "en-US" };
        Assert.True(CulturePrefix.TryMatch("EN", enabled, out var c1));
        Assert.Equal("en-US", c1);
        Assert.True(CulturePrefix.TryMatch("en-us", enabled, out var c2));
        Assert.Equal("en-US", c2);
        Assert.False(CulturePrefix.TryMatch("rau-cu", enabled, out _));
        Assert.False(CulturePrefix.TryMatch("", enabled, out _));

        Assert.Equal("/rau-cu", CulturePrefix.PathFor("vi-VN", "vi-VN", enabled, "/rau-cu"));
        Assert.Equal("/en/rau-cu", CulturePrefix.PathFor("en-US", "vi-VN", enabled, "/rau-cu"));
        Assert.Equal("/en/", CulturePrefix.PathFor("en-US", "vi-VN", enabled, "/"));
    }

    [Fact]
    public void RuntimeFallsBackWhenTheDefaultIsDisabled()
    {
        var original = (GlobalConfiguration.Cultures, GlobalConfiguration.DefaultCulture);
        try
        {
            LocalizationRuntime.Apply([new("en-US") { Name = "English" }, new("vi-VN") { Name = "Tiếng Việt" }], "vi-VN");
            Assert.Equal("vi-VN", GlobalConfiguration.DefaultCulture);
            Assert.Equal("vi-VN", GlobalConfiguration.Cultures[0].Id);

            LocalizationRuntime.Apply([new("en-US") { Name = "English" }], "vi-VN");
            Assert.Equal("en-US", GlobalConfiguration.DefaultCulture);
        }
        finally
        {
            GlobalConfiguration.Cultures = original.Cultures;
            GlobalConfiguration.DefaultCulture = original.DefaultCulture;
        }
    }

    private static string FindRepoRoot()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir != null && !File.Exists(Path.Combine(dir.FullName, "VibeCommerce.sln")))
        {
            dir = dir.Parent;
        }

        return dir?.FullName ?? throw new InvalidOperationException("Repository root not found");
    }
}
