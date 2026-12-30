using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.Extensions.Configuration;
using MockQueryable.Moq;
using Moq;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Module.Core.BackOffice.Services;
using VibeCommerce.Module.Core.BackOffice.ViewModels;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Core.Services;
using Xunit;

namespace VibeCommerce.Module.Core.Tests.Services;

/// <summary>Prices in the shopper's currency: conversion, rounding, which currency is shown, and the admin page.</summary>
public class CurrencyTests
{
    private readonly List<AppSetting> _rows = [new("Global.CurrencyCulture") { Value = "en-US" }, new("Global.CurrencyDecimalPlace") { Value = "2" }];

    private IConfigurationRoot Configuration() => new ConfigurationBuilder().AddInMemoryCollection(_rows.ToDictionary(x => x.Id, x => x.Value)).Build();

    private StoreCurrencies Read() => StoreCurrencies.Read(Configuration());

    private CurrencyAdminService Admin()
    {
        var settings = new Mock<IRepositoryWithTypedId<AppSetting, string>>();
        settings.Setup(x => x.Query()).Returns(() => _rows.AsQueryable().BuildMock());
        settings.Setup(x => x.Add(It.IsAny<AppSetting>())).Callback<AppSetting>(_rows.Add);
        return new CurrencyAdminService(settings.Object, Configuration());
    }

    private void Set(string key, string value)
    {
        _rows.RemoveAll(x => x.Id == key);
        _rows.Add(new AppSetting(key) { Value = value });
    }

    private static CurrencySettingsForm Form(params CurrencyForm[] currencies) => new() { StoreCode = "USD", Currencies = currencies };

    [Fact]
    public void A_store_that_set_nothing_only_has_its_own_currency()
    {
        var currencies = Read();
        Assert.Equal(["USD"], currencies.Enabled.Select(x => x.Code));
        Assert.Same(currencies.Store, currencies.Resolve("JPY", "ja-JP"));
        var service = new CurrencyService(Configuration());
        service.SetDisplay("JPY", "ja-JP");
        Assert.Equal("$12.50", service.FormatPrice(12.5m));
    }

    [Theory]
    [InlineData(0, 12.34, 1851)]
    [InlineData(100, 12.34, 1900)]
    [InlineData(100, 0.01, 100)] // never shown as free
    [InlineData(100, 0, 0)]
    [InlineData(0, -12.34, -1851)]
    public void Prices_are_converted_and_rounded(double roundTo, double amount, double expected)
    {
        var yen = new DisplayCurrency("JPY", "ja-JP", 0, 150, (decimal)roundTo, false);
        Assert.Equal((decimal)expected, yen.Convert((decimal)amount));
    }

    [Fact]
    public void Dollars_of_another_country_do_not_read_as_the_stores()
    {
        string Shown(string code) => Read().All.Single(x => x.Code == code).Format(10);
        Assert.StartsWith("A$", Shown("AUD"));
        Assert.StartsWith("S$", Shown("SGD"));
        Assert.StartsWith("CN¥", Shown("CNY"));
        Set("Global.CurrencyCulture", "en-AU");
        Assert.StartsWith("US$", Shown("USD"));
    }

    [Fact]
    public void The_pick_wins_over_the_language_and_a_currency_that_is_off_is_ignored()
    {
        Set(StoreCurrencies.EnabledKey, "USD,JPY,VND");
        Set(StoreCurrencies.LanguagePrefix + "ja-JP", "JPY");
        Set(StoreCurrencies.LanguagePrefix + "ko-KR", "KRW");
        var currencies = Read();
        Assert.Equal("JPY", currencies.Resolve(null, "ja-JP").Code);
        Assert.Equal("VND", currencies.Resolve("vnd", "ja-JP").Code);
        Assert.Equal("USD", currencies.Resolve("USD", "ja-JP").Code);
        Assert.Equal("JPY", currencies.Resolve("EUR", "ja-JP").Code);
        Assert.Equal("USD", currencies.Resolve(null, "ko-KR").Code);
    }

    [Fact]
    public async Task Charges_stay_in_the_store_currency()
    {
        Assert.True((await Admin().Save(Form(new CurrencyForm { Code = "VND", IsEnabled = true, Rate = 26_000, RoundTo = 1000 }))).Success);
        var service = new CurrencyService(Configuration());
        service.SetDisplay("VND", null);
        Assert.Equal("$10.00", service.FormatCurrency(10));
        Assert.Contains("260.000", service.FormatPrice(10));
        Assert.Contains("260.000", DisplayCurrency.FormatAt("VND", 26_000, 10));
        Assert.Null(DisplayCurrency.FormatAt(null, null, 10));
    }

    [Fact]
    public async Task Rates_follow_when_the_store_charges_in_another_currency()
    {
        Assert.True((await Admin().Save(Form(
            new CurrencyForm { Code = "VND", IsEnabled = true, Rate = 26_000 },
            new CurrencyForm { Code = "JPY", IsEnabled = true, Rate = 130 }))).Success);
        Set("Global.CurrencyCulture", "ja-JP");
        var currencies = Read();
        Assert.Equal(["JPY", "USD", "VND"], currencies.Enabled.Select(x => x.Code).Order());
        Assert.Equal(200, currencies.All.Single(x => x.Code == "VND").Rate);
        Assert.Equal(1m / 130, currencies.All.Single(x => x.Code == "USD").Rate);
    }

    [Fact]
    public async Task Saved_settings_are_hidden_and_read_back()
    {
        Assert.True(Admin().Get().Currencies.Single(x => x.Code == "JPY").IsReferenceRate);
        Assert.True((await Admin().Save(Form(new CurrencyForm { Code = "JPY", IsEnabled = true, Rate = 151.5m, RoundTo = 10 }))).Success);
        var row = Admin().Get().Currencies.Single(x => x.Code == "JPY");
        Assert.Equal((true, 151.5m, 10m, false), (row.IsEnabled, row.Rate, row.RoundTo, row.IsReferenceRate));
        Assert.All(_rows.Where(x => x.Id.StartsWith("Currencies.")), x => Assert.False(x.IsVisibleInCommonSettingPage));
    }

    [Fact]
    public async Task Wrong_settings_are_refused()
    {
        var count = _rows.Count;
        Assert.False((await Admin().Save(null)).Success);
        Assert.False((await Admin().Save(new CurrencySettingsForm { StoreCode = "VND" })).Success); // typed against another currency
        Assert.False((await Admin().Save(Form(new CurrencyForm { Code = "JPY", Rate = 0 }))).Success);
        Assert.False((await Admin().Save(Form(new CurrencyForm { Code = "JPY", Rate = 1, RoundTo = -1 }))).Success);
        Assert.False((await Admin().Save(Form(new CurrencyForm { Code = "XXX", Rate = 1 }))).Success);
        Assert.False((await Admin().Save(Form(new CurrencyForm { Code = "JPY", Rate = 1 }, new CurrencyForm { Code = "jpy", Rate = 2 }))).Success);
        Assert.Equal(count, _rows.Count);
    }
}
