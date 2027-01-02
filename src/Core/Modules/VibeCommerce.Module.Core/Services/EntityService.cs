using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using VibeCommerce.Infrastructure.Events;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Module.Core.Events;
using VibeCommerce.Module.Core.Models;

namespace VibeCommerce.Module.Core.Services;

public class EntityService(IRepository<Entity> entityRepository, IDomainEventPublisher events) : IEntityService
{
    private readonly IRepository<Entity> _entityRepository = entityRepository;
    private readonly IDomainEventPublisher _events = events;

    public string ToSafeSlug(string slug, long entityId, string entityTypeId)
    {
        var i = 2;
        while (true)
        {
            var lowered = slug.ToLowerInvariant();
            var entity = _entityRepository.Query().FirstOrDefault(x => x.Slug.ToLower() == lowered);
            if (entity != null && !(entity.EntityId == entityId && entity.EntityTypeId == entityTypeId))
            {
                slug = $"{slug}-{i}";
                i++;
            }
            else
            {
                break;
            }
        }

        return slug;
    }

    public Entity Get(long entityId, string entityTypeId)
    {
        return _entityRepository.Query().FirstOrDefault(x => x.EntityId == entityId && x.EntityTypeId == entityTypeId);
    }

    public void Add(string name, string slug, long entityId, string entityTypeId)
    {
        var entity = new Entity
        {
            Name = name,
            Slug = slug,
            EntityId = entityId,
            EntityTypeId = entityTypeId
        };

        _entityRepository.Add(entity);
    }

    public void Update(string newName, string newSlug, long entityId, string entityTypeId)
    {
        var entity = _entityRepository.Query().First(x => x.EntityId == entityId && x.EntityTypeId == entityTypeId);
        entity.Name = newName;
        entity.Slug = newSlug;
    }

    public async Task Remove(long entityId, string entityTypeId)
    {
        var entity = _entityRepository.Query().FirstOrDefault(x => x.EntityId == entityId && x.EntityTypeId == entityTypeId);

        if (entity != null)
        {
             await _events.Publish(new EntityDeleting { EntityId = entity.Id });
            _entityRepository.Remove(entity);
        }
    }

    public async Task<IReadOnlyList<string>> ToSafeSlugs(IReadOnlyList<(long EntityId, string Slug)> records, string entityTypeId)
    {
        var owners = new Dictionary<string, (long EntityId, string EntityTypeId)>();
        foreach (var x in await _entityRepository.Query().AsNoTracking().Select(x => new { x.Slug, x.EntityId, x.EntityTypeId }).ToListAsync())
        {
            owners.TryAdd(x.Slug.ToLowerInvariant(), (x.EntityId, x.EntityTypeId));
        }

        var slugs = new List<string>(records.Count);
        foreach (var (entityId, wanted) in records)
        {
            var slug = wanted;
            for (var i = 2; owners.TryGetValue(slug.ToLowerInvariant(), out var owner) && (entityId == 0 || owner != (entityId, entityTypeId)); i++)
            {
                slug = $"{wanted}-{i}";
            }

            owners[slug.ToLowerInvariant()] = (entityId, entityTypeId);
            slugs.Add(slug);
        }

        return slugs;
    }

    public async Task SetAll(IReadOnlyList<(long EntityId, string Name, string Slug)> records, string entityTypeId)
    {
        var ids = records.Select(x => x.EntityId).ToList();
        var entities = (await _entityRepository.Query().Where(x => x.EntityTypeId == entityTypeId && ids.Contains(x.EntityId)).ToListAsync())
            .DistinctBy(x => x.EntityId)
            .ToDictionary(x => x.EntityId);
        foreach (var (entityId, name, slug) in records)
        {
            if (entities.TryGetValue(entityId, out var entity))
            {
                entity.Name = name;
                entity.Slug = slug;
            }
            else
            {
                Add(name, slug, entityId, entityTypeId);
            }
        }
    }
}
