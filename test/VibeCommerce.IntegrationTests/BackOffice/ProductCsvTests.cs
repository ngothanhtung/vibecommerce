using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VibeCommerce.Infrastructure.Helpers;
using VibeCommerce.Module.Catalog.BackOffice.Services;
using VibeCommerce.Module.Catalog.Models;
using VibeCommerce.Module.Core.BackOffice.Services;
using VibeCommerce.Module.Core.Data;
using Xunit;

namespace VibeCommerce.IntegrationTests.BackOffice;

/// <summary>Products as a CSV file: nothing is written before the preview is accepted, and then all of it or nothing.</summary>
[Collection(PosCollection.Name)]
public class ProductCsvTests(PosApiFactory factory)
{
    private static ProductCsvService Service(IServiceProvider services) => services.New<ProductCsvService>(services.New<ProductAdminService>(services.New<TranslationAdminService>()));

    private static MemoryStream File(string text) => new(Encoding.UTF8.GetBytes(text));

    private Task<T> Run<T>(Func<ProductCsvService, VibeDbContext, Task<T>> action) =>
        factory.InScope(services => action(Service(services), services.GetRequiredService<VibeDbContext>()));

    private Task<Product> Fresh(long id) => Run((_, db) => TestData.Fresh<Product>(db).Include(x => x.Categories).Include(x => x.PriceHistories).SingleAsync(x => x.Id == id));

    [Fact]
    public async Task An_exported_file_comes_back_without_a_single_change()
    {
        var (name, sku, categoryId) = await Run(async (_, db) =>
        {
            var root = new Category { Name = TestData.Unique("Rau củ"), Slug = TestData.Unique("c"), IsPublished = true };
            var child = new Category { Name = "Rau lá", Slug = TestData.Unique("c"), IsPublished = true, Parent = root };
            db.Add(child);
            var (parent, _) = await TestData.ProductWithVariants(db, 12_500, true, TestData.Unique("V1"), TestData.Unique("V2"));
            parent.Name = "=Rau \"sạch\", loại 1 " + TestData.Unique("x");
            parent.ShortDescription = "Dòng một\r\nDòng hai; có dấu ' và ,";
            parent.Gtin = "08934567890123";
            parent.SpecialPrice = 10_000;
            parent.SpecialPriceStart = DateTimeOffset.UtcNow;
            parent.AddCategory(new ProductCategory { Category = child });
            await db.SaveChangesAsync();
            return (parent.Name, parent.Sku, child.Id);
        });

        var bytes = await Run((csv, _) => csv.Export(BackOfficeServices.Grid("Search", sku)));
        var rows = Csv.Parse(Encoding.UTF8.GetString(bytes).TrimStart('\uFEFF'), ',');
        Assert.Equal(4, rows.Count);
        Assert.Equal("'" + name, rows[1].Cells[3]);

        var preview = await Run((csv, _) => csv.Preview(new MemoryStream(bytes)));
        Assert.Null(preview.Problem);
        Assert.Equal((3, 3, 0), (preview.Total, preview.Unchanged, preview.Rows.Count));
        Assert.False(preview.StockIgnored);

        // The same file saved by a spreadsheet set to Vietnamese.
        var semicolons = Csv.Write(rows.Select(x => (IReadOnlyList<string>)x.Cells), ';');
        Assert.Equal(3, (await Run((csv, _) => csv.Preview(File(semicolons)))).Unchanged);
        Assert.True(categoryId > 0);
    }

    [Fact]
    public async Task Changed_cells_are_previewed_then_saved_and_the_others_stay()
    {
        var product = await Run((_, db) => TestData.Product(db, 100));
        var newSku = TestData.Unique("NEW");
        var file = $"Sku,Name,Price,Published,Stock,Màu\n{product.Sku.ToLowerInvariant()},{product.Name},150,,99,đỏ\n{newSku},Cà chua {newSku},20,,5,\n";

        var preview = await Run((csv, _) => csv.Preview(File(file)));
        Assert.Equal((1, 1, 0), (preview.Creates, preview.Updates, preview.Errors));
        Assert.Equal(["Màu"], preview.IgnoredColumns);
        Assert.True(preview.StockIgnored);
        var change = Assert.Single(preview.Rows.Single(x => x.Action == "update").Changes, x => x.Column == "Price");
        Assert.Equal(("100", "150"), (change.From, change.To));
        Assert.Equal(100, (await Fresh(product.Id)).Price);

        var result = await Run((csv, _) => csv.Import(File(file), preview.Fingerprint));
        Assert.True(result.Success, result.Error);
        Assert.Equal((1, 1), (result.Value.Created, result.Value.Updated));

        var saved = await Fresh(product.Id);
        Assert.Equal((150, true, 0), (saved.Price, saved.IsPublished, saved.StockQuantity));
        Assert.Single(saved.PriceHistories);
        // A new product waits hidden, with no stock and an address of its own.
        var created = await Run((_, db) => TestData.Fresh<Product>(db).SingleAsync(x => x.Sku == newSku));
        Assert.Equal((20, false, 0, true), (created.Price, created.IsPublished, created.StockQuantity, created.IsVisibleIndividually));
        Assert.False(string.IsNullOrEmpty(created.Slug));

        // Importing it again changes nothing.
        Assert.Equal(2, (await Run((csv, _) => csv.Preview(File(file)))).Unchanged);
    }

    [Fact]
    public async Task One_bad_row_keeps_the_whole_file_out()
    {
        var product = await Run((_, db) => TestData.Product(db, 100));
        var file = $"Id,Price\n{product.Id},150\n999999999,10\n";
        var preview = await Run((csv, _) => csv.Preview(File(file)));
        Assert.Equal(("error", 3), (preview.Rows[0].Action, preview.Rows[0].Line));
        Assert.False((await Run((csv, _) => csv.Import(File(file), preview.Fingerprint))).Success);
        Assert.Equal(100, (await Fresh(product.Id)).Price);
    }

    [Fact]
    public async Task Products_changed_after_the_preview_are_not_overwritten()
    {
        var product = await Run((_, db) => TestData.Product(db, 100));
        var file = $"Id,Price\n{product.Id},150\n";
        var preview = await Run((csv, _) => csv.Preview(File(file)));
        await Run((_, db) => db.Set<Product>().Where(x => x.Id == product.Id).ExecuteUpdateAsync(s => s.SetProperty(x => x.Price, 120)));
        Assert.False((await Run((csv, _) => csv.Import(File(file), preview.Fingerprint))).Success);
        Assert.Equal(120, (await Fresh(product.Id)).Price);
    }

    [Theory]
    [InlineData("Price", "1.250.000")]
    [InlineData("Price", "12,500")]
    [InlineData("Price", "1.000")]
    [InlineData("Price", "-5")]
    [InlineData("Price", "")]
    [InlineData("Name", "")]
    [InlineData("Gtin", "8.93456E+12")]
    [InlineData("Published", "maybe")]
    [InlineData("Brand", "No such brand")]
    [InlineData("Categories", "No such category")]
    [InlineData("WeightGrams", "1.5kg")]
    [InlineData("SpecialPriceStart", "31/12/2027")]
    public async Task A_cell_that_would_have_to_be_guessed_is_an_error(string column, string value)
    {
        var product = await Run((_, db) => TestData.Product(db, 100));
        var preview = await Run((csv, _) => csv.Preview(File($"Id,{column}\n{product.Id},{Csv.Quote(value)}\n")));
        Assert.Equal(column, Assert.Single(Assert.Single(preview.Rows).Errors).Column);
    }

    [Fact]
    public async Task A_sku_cannot_end_up_on_two_products_but_two_products_can_swap()
    {
        var (a, b) = await Run(async (_, db) => (await TestData.Product(db, 1), await TestData.Product(db, 2)));
        Assert.Equal(1, (await Run((csv, _) => csv.Preview(File($"Id,Sku\n{a.Id},{b.Sku}\n")))).Errors);
        Assert.Equal(1, (await Run((csv, _) => csv.Preview(File($"Id,Price\n{a.Id},5\n{a.Id},6\n")))).Errors);

        var swap = $"Id,Sku\n{a.Id},{b.Sku}\n{b.Id},{a.Sku}\n";
        var preview = await Run((csv, _) => csv.Preview(File(swap)));
        Assert.Equal((2, 0), (preview.Updates, preview.Errors));
        Assert.True((await Run((csv, _) => csv.Import(File(swap), preview.Fingerprint))).Success);
        Assert.Equal(b.Sku, (await Fresh(a.Id)).Sku);
    }

    [Fact]
    public async Task Variants_change_price_only_and_follow_their_product()
    {
        var (parent, variants) = await Run((_, db) => TestData.ProductWithVariants(db, 10, true, TestData.Unique("V1"), TestData.Unique("V2")));
        var file = $"Id,Price,WeightGrams\n{parent.Id},10,250\n{variants[0].Id},15,\n";
        var preview = await Run((csv, _) => csv.Preview(File(file)));
        Assert.Equal((2, 0), (preview.Updates, preview.Errors));
        var result = await Run((csv, _) => csv.Import(File(file), preview.Fingerprint));
        Assert.True(result.Success, result.Error);
        Assert.Equal((15, 250), ((await Fresh(variants[0].Id)).Price, (await Fresh(variants[0].Id)).Weight));
        Assert.Equal((10, 250), ((await Fresh(variants[1].Id)).Price, (await Fresh(variants[1].Id)).Weight));
        Assert.Equal(1, (await Run((csv, _) => csv.Preview(File($"Id,WeightGrams\n{variants[0].Id},90\n")))).Errors);
    }

    [Theory]
    [InlineData("")]
    [InlineData("Id,Name\n")]
    [InlineData("Name,Price\nA,1\n")]
    [InlineData("Id,Id\n1,1\n")]
    [InlineData("Id,Name\n1,\"never closed\n")]
    [InlineData("PK\u0003\u0004")]
    public async Task An_unusable_file_says_why(string text) => Assert.NotNull((await Run((csv, _) => csv.Preview(File(text)))).Problem);

    [Fact]
    public async Task Another_encoding_is_refused_instead_of_saving_broken_names() =>
        Assert.NotNull((await Run((csv, _) => csv.Preview(new MemoryStream(Encoding.Latin1.GetBytes("Id,Name\n1,Café\n"))))).Problem);

    [Fact]
    public async Task A_large_file_is_imported_in_reasonable_time()
    {
        var prefix = TestData.Unique("BIG");
        var file = "Sku,Name,Price\n" + string.Concat(Enumerable.Range(1, 2000).Select(i => $"{prefix}-{i},{prefix} {i},{i}\n"));
        var clock = System.Diagnostics.Stopwatch.StartNew();
        var preview = await Run((csv, _) => csv.Preview(File(file)));
        var created = await Run((csv, _) => csv.Import(File(file), preview.Fingerprint));
        var createTime = clock.Elapsed;
        Assert.Equal(2000, created.Value.Created);

        var changed = file.Replace("\n", "0\n").Replace("Price0", "Price");
        clock.Restart();
        preview = await Run((csv, _) => csv.Preview(File(changed)));
        var updated = await Run((csv, _) => csv.Import(File(changed), preview.Fingerprint));
        Assert.Equal(2000, updated.Value.Updated);
        Assert.True(createTime.TotalSeconds < 30 && clock.Elapsed.TotalSeconds < 30, $"created in {createTime}, updated in {clock.Elapsed}");
    }
}
