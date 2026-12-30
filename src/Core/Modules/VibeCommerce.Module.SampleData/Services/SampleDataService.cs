using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using VibeCommerce.Infrastructure;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Infrastructure.Json;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Core.Services;
using VibeCommerce.Module.SampleData.Data;
using VibeCommerce.Module.SampleData.ViewModels;

namespace VibeCommerce.Module.SampleData.Services;

public class SampleDataService(ISqlRepository sqlRepository, IMediaService mediaService,
    IRepositoryWithTypedId<AppSetting, string> appSettingRepository) : ISampleDataService
{
    private const string DefaultCultureKey = "Global.DefaultCultureUI";

    private const string FallbackCulture = "en-US";

    /// <summary>Languages every set comes in; Vietnamese is the one the scripts are written in.</summary>
    public static readonly string[] Cultures = ["vi-VN", "en-US", "ja-JP", "ko-KR"];

    private readonly ISqlRepository _sqlRepository = sqlRepository;
    private readonly IMediaService _mediaService = mediaService;
    private readonly IRepositoryWithTypedId<AppSetting, string> _appSettingRepository = appSettingRepository;

    /// <summary>Folder holding the sample data sets, copied next to the host's binaries.</summary>
    public static string SampleContentRoot => Path.Combine(AppContext.BaseDirectory, "SampleContent");

    public IList<string> GetAvailableIndustries()
    {
        if (!Directory.Exists(SampleContentRoot))
        {
            return [];
        }

        return [.. Directory.GetDirectories(SampleContentRoot)
            .Where(d => File.Exists(Path.Combine(d, "ResetToSampleData_Postgres.sql")))
            .Select(Path.GetFileName)
            .OrderBy(x => x)];
    }

    public async Task ResetToSampleData(SampleDataOption model)
    {
        // Only bundled sets can be used, so the name can never point outside SampleContent.
        if (model == null || !GetAvailableIndustries().Contains(model.Industry))
        {
            throw new ArgumentException($"Unknown sample data set '{model?.Industry}'.", nameof(model));
        }

        var sampleContentFolder = Path.Combine(SampleContentRoot, model.Industry);
        // Read from the database: the running configuration may not have seen a change made a moment ago.
        string[] keys = [DefaultCultureKey, StoreCurrency.CultureKey, StoreCurrency.DecimalPlacesKey, .. StoreCurrency.AmountSettings.Keys];
        var settings = await _appSettingRepository.Query().Where(x => keys.Contains(x.Id)).ToDictionaryAsync(x => x.Id, x => x.Value);
        var culture = settings.GetValueOrDefault(DefaultCultureKey);
        var savedCurrency = StoreCurrency.FindByCulture(settings.GetValueOrDefault(StoreCurrency.CultureKey));
        var currency = StoreCurrency.FindByCode(model.CurrencyCode) ?? savedCurrency ?? StoreCurrency.FindByCode(FirstRunSetup.DefaultCurrency);
        var decimals = currency == savedCurrency && int.TryParse(settings.GetValueOrDefault(StoreCurrency.DecimalPlacesKey), out var saved) ? saved : currency.DecimalPlaces;
        var translations = ReadTranslations(sampleContentFolder, culture);
        // The records hold the default language; the store's other languages (enabled ones only) get content translations.
        var others = Cultures.Where(x => x != culture).ToDictionary(x => x, x => ReadTranslations(sampleContentFolder, x));
        var lines = File.ReadLines(Path.Combine(sampleContentFolder, "ResetToSampleData_Postgres.sql"))
            .SelectMany(line => SampleSql.ContentTranslations(line, translations, others).Prepend(SampleSql.Translate(line, translations)))
            .Concat(SampleSql.InCurrency(currency, decimals, currency.ConvertSettings(settings)));
        _sqlRepository.RunCommands(_sqlRepository.PostgresCommands(lines));

        await CopyImages(sampleContentFolder);
        // The script bypasses EF, which would otherwise tell the headless storefront what changed.
        _sqlRepository.RunCommand($"SELECT pg_notify('{StorefrontChanges.Channel}', '{StorefrontChanges.All}')");
    }

    /// <summary>
    /// Texts of the set in <paramref name="culture"/> (Translations/&lt;culture&gt;.json, generated with the script), or an
    /// empty map for Vietnamese, the language the scripts are written in.
    /// </summary>
    public static IReadOnlyDictionary<string, string> ReadTranslations(string sampleContentFolder, string culture)
    {
        var language = (culture ?? "").Split('-')[0].ToLowerInvariant();
        if (language == "vi")
        {
            return new Dictionary<string, string>();
        }

        var folder = Path.Combine(sampleContentFolder, "Translations");
        var file = Directory.GetFiles(folder, "*.json").FirstOrDefault(x => language.Length > 0 && Path.GetFileName(x).StartsWith(language + "-", StringComparison.OrdinalIgnoreCase))
            ?? Path.Combine(folder, FallbackCulture + ".json");
        return VibeJson.Deserialize<Dictionary<string, string>>(File.ReadAllText(file));
    }

    private async Task CopyImages(string sampleContentFolder)
    {
        var imageFolder = Path.Combine(sampleContentFolder, "Images");
        IEnumerable<string> files = Directory.GetFiles(imageFolder);
        foreach (var file in files)
        {
            using var stream = File.OpenRead(file);
            await _mediaService.SaveMediaAsync(stream, Path.GetFileName(file));
        }
    }
}
