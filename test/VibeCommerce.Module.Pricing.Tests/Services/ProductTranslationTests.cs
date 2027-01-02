using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using MockQueryable;
using Moq;
using VibeCommerce.Infrastructure;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Infrastructure.Localization;
using VibeCommerce.Infrastructure.Web.SmartTable;
using VibeCommerce.Module.Catalog.BackOffice.Services;
using VibeCommerce.Module.Catalog.BackOffice.ViewModels;
using VibeCommerce.Module.Catalog.Models;
using VibeCommerce.Module.Catalog.Services;
using VibeCommerce.Module.Core.BackOffice.Services;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Core.Services;
using Xunit;

namespace VibeCommerce.Module.Pricing.Tests.Services;

/// <summary>Product texts in several languages: saved with the product, and which products still miss one.</summary>
public sealed class ProductTranslationTests : IDisposable
{
    private readonly (IList<Culture>, string) _original = (GlobalConfiguration.Cultures, GlobalConfiguration.DefaultCulture);
    private readonly List<LocalizedContentProperty> _rows = [];
    private readonly List<Product> _products = [];

    public ProductTranslationTests()
    {
        GlobalConfiguration.Cultures = [new Culture("en-US"), new Culture("vi-VN"), new Culture("ja-JP"), new Culture("ko-KR") { IsEnabled = false }];
        GlobalConfiguration.DefaultCulture = "en-US";
    }

    public void Dispose() => (GlobalConfiguration.Cultures, GlobalConfiguration.DefaultCulture) = _original;

    private static Mock<IRepository<T>> Repo<T>(List<T> items) where T : Infrastructure.Models.EntityBase
    {
        var repository = new Mock<IRepository<T>>();
        repository.Setup(x => x.Query()).Returns(() => items.BuildMock());
        repository.Setup(x => x.Add(It.IsAny<T>())).Callback<T>(items.Add);
        repository.Setup(x => x.Remove(It.IsAny<T>())).Callback<T>(x => items.Remove(x));
        return repository;
    }

    private ProductAdminService Service() => new(
        Repo(_products).Object, Mock.Of<IMediaService>(), Mock.Of<IMediaUploadService>(), Mock.Of<IProductService>(), Repo<ProductLink>([]).Object,
        Repo<ProductCategory>([]).Object, Repo<ProductOptionValue>([]).Object, Repo<ProductAttributeValue>([]).Object, Repo<ProductMedia>([]).Object,
        Repo<Category>([]).Object, Repo<Vendor>([]).Object, Repo<Brand>([]).Object, Mock.Of<IBackOfficeContext>(), new TranslationAdminService(Repo(_rows).Object));

    private Product Add(long id, string name, string description = null)
    {
        var product = new Product { Name = name, Description = description };
        typeof(Infrastructure.Models.EntityBaseWithTypedId<long>).GetProperty("Id")!.SetValue(product, id);
        _products.Add(product);
        return product;
    }

    private void Translate(long id, string culture, string property, string value) =>
        _rows.Add(new LocalizedContentProperty { EntityType = "Product", EntityId = id, CultureId = culture, ProperyName = property, Value = value });

    private async Task<Dictionary<string, string>> Missing() =>
        (await Service().GetGrid(new SmartTableParam { Pagination = new Pagination { Number = 10 }, Search = new Search(), Sort = new Sort() })).Items
            .ToDictionary(x => x.Name, x => string.Join(',', x.MissingTranslations));

    [Fact]
    public async Task The_list_shows_which_languages_miss_a_text()
    {
        Add(1, "Done");
        Add(2, "Description missing", "<p>Text</p>");
        Add(3, "Nothing");
        foreach (var culture in new[] { "vi-VN", "ja-JP" })
        {
            Translate(1, culture, "Name", "x");
            Translate(2, culture, "Name", "x");
        }

        Translate(2, "vi-VN", "Description", "x");
        Translate(2, "ja-JP", "Description", ""); // left by an older version: not a translation

        var missing = await Missing();
        Assert.Equal(("", "ja-JP", "vi-VN,ja-JP"), (missing["Done"], missing["Description missing"], missing["Nothing"]));
    }

    [Fact]
    public async Task An_empty_text_removes_the_translation()
    {
        Add(1, "Soap");
        Translate(1, "vi-VN", "Name", "Xà phòng");
        Translate(1, "vi-VN", "Description", "Cũ");
        Assert.True((await Service().SaveTranslation(1, "vi-VN", new ProductTranslationForm { Name = " Xà bông ", Description = "" })).Success);
        var row = Assert.Single(_rows);
        Assert.Equal(("Name", "Xà bông"), (row.ProperyName, row.Value));
    }

    [Theory]
    [InlineData("en-US")] // the product itself is written in it
    [InlineData("ko-KR")] // switched off
    [InlineData("xx")]
    public async Task A_product_is_not_saved_with_texts_of_a_language_the_store_does_not_translate(string culture)
    {
        var form = new ProductForm { Product = new ProductVm { Name = "Soap", Translations = [new ProductContentVm { Culture = culture, Name = "x" }] } };
        Assert.False((await Service().Create(form)).Success);
        Assert.Empty(_rows);
    }
}
