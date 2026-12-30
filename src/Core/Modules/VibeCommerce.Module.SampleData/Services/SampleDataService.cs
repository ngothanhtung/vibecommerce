using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using VibeCommerce.Infrastructure;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Infrastructure.Json;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Core.Services;
using VibeCommerce.Module.SampleData.Data;
using VibeCommerce.Module.SampleData.ViewModels;

namespace VibeCommerce.Module.SampleData.Services;

public class SampleDataService(ISqlRepository sqlRepository, IMediaService mediaService,
    IRepositoryWithTypedId<AppSetting, string> appSettingRepository) : ISampleDataService
{
    private const string FallbackCulture = "en-US";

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
        var culture = await _appSettingRepository.Query().Where(x => x.Id == "Global.DefaultCultureUI").Select(x => x.Value).FirstOrDefaultAsync();
        var translations = ReadTranslations(sampleContentFolder, culture);
        var lines = File.ReadLines(Path.Combine(sampleContentFolder, "ResetToSampleData_Postgres.sql"))
            .Select(line => SampleSql.Translate(line, translations));
        _sqlRepository.RunCommands(_sqlRepository.PostgresCommands(lines));

        await CopyImages(sampleContentFolder);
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
