using System.Collections.Generic;
using System.Threading.Tasks;
using VibeCommerce.Module.Core.Models;

namespace VibeCommerce.Module.Core.Services;

public interface IEntityService
{
    string ToSafeSlug(string slug, long entityId, string entityTypeId);

    Entity Get(long entityId, string entityTypeId);

    void Add(string name, string slug, long entityId, string entityTypeId);

    void Update(string newName, string newSlug, long entityId, string entityTypeId);

    Task Remove(long entityId, string entityTypeId);

    /// <summary>
    /// <see cref="ToSafeSlug"/> for many records at once: a free slug for each, in the same order (Id 0 = a new record). Save
    /// them with <see cref="SetAll"/>.
    /// </summary>
    Task<IReadOnlyList<string>> ToSafeSlugs(IReadOnlyList<(long EntityId, string Slug)> records, string entityTypeId);

    /// <summary>Adds or updates the name and slug of many records.</summary>
    Task SetAll(IReadOnlyList<(long EntityId, string Name, string Slug)> records, string entityTypeId);
}
