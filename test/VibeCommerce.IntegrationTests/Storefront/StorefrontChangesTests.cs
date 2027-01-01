using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Module.Catalog.Models;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Core.Models;
using Xunit;

namespace VibeCommerce.IntegrationTests.Storefront;

/// <summary>What a save announces to the headless storefront, so it renders the right pages again.</summary>
[Collection(PosCollection.Name)]
public class StorefrontChangesTests(PosApiFactory factory)
{
    private readonly PosApiFactory _factory = factory;

    [Fact]
    public async Task ProductChange_NamesListsAndTheProduct()
    {
        var product = await NewProduct();

        var tags = await TagsOf(db => db.Set<Product>().Single(p => p.Id == product.Id).Price = 12);

        Assert.Equal(["product:" + product.Id, "products"], tags);
    }

    [Fact]
    public async Task StockChange_NamesOnlyTheProduct()
    {
        var product = await NewProduct();

        var tags = await TagsOf(db => db.Set<Product>().Single(p => p.Id == product.Id).StockQuantity = 7);

        Assert.Equal(["product:" + product.Id], tags);
    }

    [Fact]
    public async Task NewProduct_NamesLists()
    {
        var tags = await TagsOf(db => db.Set<Product>().Add(BuildProduct()));

        Assert.Contains("products", tags);
        Assert.DoesNotContain(tags, tag => tag.StartsWith("product:", StringComparison.Ordinal) && !long.TryParse(tag[8..], out _));
    }

    [Fact]
    public async Task SettingChange_NamesEverything()
    {
        var tags = await TagsOf(db =>
        {
            var setting = db.Set<AppSetting>().Single(s => s.Id == "Global.TimeZoneId");
            db.Entry(setting).Property(s => s.Value).IsModified = true;
        });

        Assert.Equal([StorefrontChanges.All], tags);
    }

    [Fact]
    public async Task ChangeNoPageShows_IsNotAnnounced()
    {
        var tags = await TagsOf(db => db.Set<Role>().First().Description = Guid.NewGuid().ToString());

        Assert.Empty(tags);
    }

    private static Product BuildProduct()
    {
        var name = "Storefront " + Guid.NewGuid().ToString("N");
        return new Product { Name = name, Slug = name.Replace(' ', '-').ToLowerInvariant(), CreatedById = 10, LatestUpdatedById = 10 };
    }

    private Task<Product> NewProduct() => _factory.InScope(async services =>
    {
        var db = _factory.NewDbContext(services);
        var product = BuildProduct();
        db.Add(product);
        await db.SaveChangesAsync();
        return product;
    });

    private async Task<string[]> TagsOf(Action<VibeDbContext> change)
    {
        // Its own connection: one from the pool may still hold the notifications of an earlier listener.
        await using var connection = new NpgsqlConnection(_factory.ConnectionString + ";Pooling=false");
        await connection.OpenAsync();
        var tags = new List<string>();
        var done = "done-" + Guid.NewGuid().ToString("N");
        connection.Notification += (_, e) => tags.AddRange(e.Payload.Split(','));
        await using (var listen = new NpgsqlCommand($"LISTEN {StorefrontChanges.Channel}", connection))
        {
            await listen.ExecuteNonQueryAsync();
        }

        await _factory.InScope(async services =>
        {
            var db = _factory.NewDbContext(services);
            change(db);
            await db.SaveChangesAsync();
            // Notifications arrive in order: once this one is here, there is nothing more to wait for.
            await db.Database.ExecuteSqlAsync($"SELECT pg_notify({StorefrontChanges.Channel}, {done})");
        });

        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        while (!tags.Contains(done))
        {
            await connection.WaitAsync(timeout.Token);
        }

        return [.. tags.Where(tag => tag != done).Distinct().Order(StringComparer.Ordinal)];
    }
}
