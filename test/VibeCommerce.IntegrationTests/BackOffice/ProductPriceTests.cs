using System;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VibeCommerce.Module.Catalog.BackOffice.Services;
using VibeCommerce.Module.Catalog.BackOffice.ViewModels;
using VibeCommerce.Module.Catalog.Models;
using VibeCommerce.Module.Core.Data;
using Xunit;

namespace VibeCommerce.IntegrationTests.BackOffice;

/// <summary>Bulk price editing ("Cập nhật giá"): every change or none, each one kept in the price history.</summary>
[Collection(PosCollection.Name)]
public class ProductPriceTests(PosApiFactory factory)
{
    [Fact]
    public async Task Changes_only_the_prices_sent_and_keeps_the_history()
    {
        await factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            var prices = services.New<ProductPriceAdminService>();
            var (first, second) = (await TestData.Product(db, 100_000), await TestData.Product(db, 200_000));
            first.OldPrice = 120_000;
            second.OldPrice = 250_000;
            first.LatestUpdatedOn = second.LatestUpdatedOn = DateTimeOffset.UtcNow.AddDays(-1);
            await db.SaveChangesAsync();

            var result = await prices.Update([
                new ProductPriceItemForm { Id = first.Id, NewPrice = 90_000 },
                new ProductPriceItemForm { Id = second.Id, ClearOldPrice = true }
            ]);

            Assert.True(result.Success, result.Error);
            await db.Entry(first).ReloadAsync();
            await db.Entry(second).ReloadAsync();
            Assert.Equal((90_000m, 120_000m), (first.Price, first.OldPrice));
            Assert.Equal((200_000m, null), (second.Price, second.OldPrice));
            // The cash registers and the storefront caches go by this date.
            Assert.All([first, second], x => Assert.True(x.LatestUpdatedOn > DateTimeOffset.UtcNow.AddMinutes(-5)));
            Assert.Equal([90_000m, 200_000m], await db.Set<ProductPriceHistory>().Where(x => x.Product.Id == first.Id || x.Product.Id == second.Id).OrderBy(x => x.Price).Select(x => x.Price.Value).ToListAsync());
        });
    }

    [Fact]
    public async Task One_bad_row_saves_nothing()
    {
        await factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            var prices = services.New<ProductPriceAdminService>();
            var product = await TestData.Product(db, 100_000);
            var change = new ProductPriceItemForm { Id = product.Id, NewPrice = 90_000 };

            Assert.False((await prices.Update([change, new ProductPriceItemForm { Id = product.Id, NewOldPrice = -1 }])).Success);
            Assert.False((await prices.Update([change, new ProductPriceItemForm { Id = long.MaxValue, NewPrice = 1 }])).Success);

            Assert.Equal(100_000, await db.Set<Product>().AsNoTracking().Where(x => x.Id == product.Id).Select(x => x.Price).SingleAsync());
        });
    }
}
