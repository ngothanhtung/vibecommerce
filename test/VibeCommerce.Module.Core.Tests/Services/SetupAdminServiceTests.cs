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
    public async Task The_time_zone_is_saved()
    {
        Assert.True((await Service().SaveTimeZone(new SetupTimeZoneForm { TimeZoneId = "America/New_York" })).Success);
        Assert.Equal("America/New_York", Saved("Global.TimeZoneId"));
        Assert.Equal("vi-VN", Saved("Global.CurrencyCulture"));
    }

    [Fact]
    public async Task The_currency_is_saved_with_its_decimals_and_default_amounts()
    {
        _rows.Add(new AppSetting("RewardPoints.ExchangeRate") { Value = "1000" });
        _rows.Add(new AppSetting("Affiliates.MinimumPayout") { Value = "200000" });
        for (var i = 0; i < 2; i++) // sent twice: converted once
        {
            Assert.True((await Service().SaveCurrency(new SetupCurrencyForm { CurrencyCode = "USD" })).Success);
            Assert.Equal("en-US", Saved("Global.CurrencyCulture"));
            Assert.Equal("2", Saved("Global.CurrencyDecimalPlace"));
            Assert.Equal("0.04", Saved("RewardPoints.ExchangeRate"));
            Assert.Equal("8", Saved("Affiliates.MinimumPayout"));
        }

        Assert.Equal("USD", (await Service().GetState()).CurrencyCode);
    }

    [Fact]
    public async Task The_decimals_can_be_changed_alone()
    {
        _rows.Add(new AppSetting("Affiliates.MinimumPayout") { Value = "150000" });
        Assert.True((await Service().SaveCurrency(new SetupCurrencyForm { CurrencyCode = "VND", DecimalPlaces = 2 })).Success);
        Assert.Equal("2", Saved("Global.CurrencyDecimalPlace"));
        Assert.Equal("150000", Saved("Affiliates.MinimumPayout"));
        Assert.False((await Service().SaveCurrency(new SetupCurrencyForm { CurrencyCode = "VND", DecimalPlaces = 9 })).Success);
        Assert.Equal("2", Saved("Global.CurrencyDecimalPlace"));
    }

    [Fact]
    public async Task Default_amounts_survive_every_currency_and_typed_ones_are_converted()
    {
        _rows.Add(new AppSetting("Affiliates.MinimumPayout") { Value = "200000" });
        _rows.Add(new AppSetting("RewardPoints.PointsForPurchasesAmount") { Value = "50000" });
        foreach (var currency in StoreCurrency.All.Reverse())
        {
            Assert.True((await Service().SaveCurrency(new SetupCurrencyForm { CurrencyCode = currency.Code })).Success);
            if (currency.Code == "CNY")
            {
                Assert.Equal("10", Saved("RewardPoints.PointsForPurchasesAmount"));
            }
        }

        Assert.Equal("vi-VN", Saved("Global.CurrencyCulture"));
        Assert.Equal("200000", Saved("Affiliates.MinimumPayout"));
    }

    [Theory]
    [InlineData("")]
    [InlineData("XYZ")]
    [InlineData(null)]
    public async Task An_unknown_currency_is_refused(string code)
    {
        Assert.False((await Service().SaveCurrency(new SetupCurrencyForm { CurrencyCode = code })).Success);
        Assert.Equal("vi-VN", Saved("Global.CurrencyCulture"));
    }

    [Theory]
    [InlineData("")]
    [InlineData("Mars/Base")]
    [InlineData(null)]
    public async Task An_invalid_time_zone_is_refused(string timeZone)
    {
        Assert.False((await Service().SaveTimeZone(new SetupTimeZoneForm { TimeZoneId = timeZone })).Success);
        Assert.Equal("Asia/Ho_Chi_Minh", Saved("Global.TimeZoneId"));
    }
}
