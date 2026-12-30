using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Configuration;
using MockQueryable.Moq;
using Moq;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Module.Core.BackOffice.Services;
using VibeCommerce.Module.Core.BackOffice.ViewModels;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Core.Models;
using Xunit;

namespace VibeCommerce.Module.Core.Tests.Services;

public class SetupAdminServiceTests
{
    private readonly List<AppSetting> _rows =
    [
        new("Global.CurrencyCulture") { Value = "vi-VN" }, new("Global.CurrencyDecimalPlace") { Value = "0" }, new("Global.TimeZoneId") { Value = "Asia/Ho_Chi_Minh" }
    ];

    private readonly List<Entity> _entities = [];

    private SetupAdminService Service()
    {
        var settings = new Mock<IRepositoryWithTypedId<AppSetting, string>>();
        settings.Setup(x => x.Query()).Returns(() => _rows.AsQueryable().BuildMock());
        settings.Setup(x => x.Add(It.IsAny<AppSetting>())).Callback<AppSetting>(_rows.Add);
        var entities = new Mock<IRepository<Entity>>();
        entities.Setup(x => x.Query()).Returns(() => _entities.AsQueryable().BuildMock());
        var userManager = new Mock<UserManager<User>>(Mock.Of<IUserStore<User>>(), null, null, null, null, null, null, null, null);
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(_rows.ToDictionary(x => x.Id, x => x.Value)).Build();
        return new SetupAdminService(settings.Object, entities.Object, configuration, Mock.Of<IBackOfficeContext>(), userManager.Object);
    }

    private string Saved(string key) => _rows.Single(x => x.Id == key).Value;

    [Fact]
    public async Task A_store_without_the_marker_is_not_pending()
    {
        Assert.False((await Service().GetState()).Pending);
        _rows.Add(new AppSetting(FirstRunSetup.PendingKey) { Value = "true" });
        Assert.True((await Service().GetState()).Pending);
    }

    [Fact]
    public async Task Completing_ends_the_wizard()
    {
        _rows.Add(new AppSetting(FirstRunSetup.PendingKey) { Value = "true" });
        await Service().Complete();
        Assert.False((await Service().GetState()).Pending);
    }

    [Fact]
    public async Task Existing_products_are_reported()
    {
        _entities.Add(new Entity { EntityTypeId = "Page" });
        Assert.False((await Service().GetState()).HasProducts);
        _entities.Add(new Entity { EntityTypeId = "Product" });
        Assert.True((await Service().GetState()).HasProducts);
    }

    [Fact]
    public async Task The_region_is_saved()
    {
        Assert.True((await Service().SaveRegion(new SetupRegionForm { CurrencyCulture = "en-US", CurrencyDecimalPlace = 2, TimeZoneId = "America/New_York" })).Success);
        Assert.Equal("en-US", Saved("Global.CurrencyCulture"));
        Assert.Equal("2", Saved("Global.CurrencyDecimalPlace"));
        Assert.Equal("America/New_York", Saved("Global.TimeZoneId"));
    }

    [Theory]
    [InlineData("", 0, "Asia/Ho_Chi_Minh")]
    [InlineData("vi", 0, "Asia/Ho_Chi_Minh")]
    [InlineData("xx-YY-nope", 0, "Asia/Ho_Chi_Minh")]
    [InlineData("vi-VN", -1, "Asia/Ho_Chi_Minh")]
    [InlineData("vi-VN", 5, "Asia/Ho_Chi_Minh")]
    [InlineData("vi-VN", 0, "Mars/Base")]
    [InlineData("vi-VN", 0, null)]
    public async Task An_invalid_region_is_refused(string culture, int decimals, string timeZone)
    {
        Assert.False((await Service().SaveRegion(new SetupRegionForm { CurrencyCulture = culture, CurrencyDecimalPlace = decimals, TimeZoneId = timeZone })).Success);
        Assert.Equal("vi-VN", Saved("Global.CurrencyCulture"));
    }
}
