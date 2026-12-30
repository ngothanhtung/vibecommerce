using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Infrastructure.Localization;

namespace VibeCommerce.Module.Core.BackOffice.Services;

/// <summary>Translations of entity content (t_vibecommerce_localization_localized_content_properties).</summary>
public interface ITranslationAdminService
{
    /// <summary>The translated values of an entity in a language, by property name.</summary>
    Task<IDictionary<string, string>> Get(string entityType, long entityId, string culture);

    /// <summary>
    /// Creates or updates the given properties' translations (other properties are kept) and saves. An empty value removes
    /// the translation: shoppers see the original again.
    /// </summary>
    Task Save(string entityType, long entityId, string culture, IDictionary<string, string> values);

    /// <summary>Every translation of the entity type in a language that has a text, for queries.</summary>
    IQueryable<LocalizedContentProperty> Translated(string entityType, string culture);
}

public class TranslationAdminService(IRepository<LocalizedContentProperty> localizedContentPropertyRepository) : ITranslationAdminService
{
    private readonly IRepository<LocalizedContentProperty> _localizedContentPropertyRepository = localizedContentPropertyRepository;

    public async Task<IDictionary<string, string>> Get(string entityType, long entityId, string culture)
    {
        var rows = await Query(entityType, entityId, culture).ToListAsync();
        return rows.GroupBy(x => x.ProperyName).ToDictionary(g => g.Key, g => g.First().Value);
    }

    public async Task Save(string entityType, long entityId, string culture, IDictionary<string, string> values)
    {
        var rows = await Query(entityType, entityId, culture).ToListAsync();
        foreach (var (property, value) in values)
        {
            var row = rows.FirstOrDefault(x => x.ProperyName == property);
            if (string.IsNullOrWhiteSpace(value))
            {
                if (row != null)
                {
                    _localizedContentPropertyRepository.Remove(row);
                }

                continue;
            }

            if (row == null)
            {
                row = new LocalizedContentProperty { CultureId = culture, EntityId = entityId, EntityType = entityType, ProperyName = property };
                _localizedContentPropertyRepository.Add(row);
                rows.Add(row);
            }

            row.Value = value;
        }

        await _localizedContentPropertyRepository.SaveChangesAsync();
    }

    public IQueryable<LocalizedContentProperty> Translated(string entityType, string culture) =>
        _localizedContentPropertyRepository.Query().Where(x => x.EntityType == entityType && x.CultureId == culture && !string.IsNullOrEmpty(x.Value));

    private IQueryable<LocalizedContentProperty> Query(string entityType, long entityId, string culture) =>
        _localizedContentPropertyRepository.Query().Where(x => x.EntityId == entityId && x.EntityType == entityType && x.CultureId == culture);
}

public static class TranslationValues
{
    /// <summary>The translation of <paramref name="property"/>, or <paramref name="fallback"/> (the default-language value).</summary>
    public static string Or(this IDictionary<string, string> translations, string property, string fallback) =>
        translations.TryGetValue(property, out var value) && value != null ? value : fallback;
}
