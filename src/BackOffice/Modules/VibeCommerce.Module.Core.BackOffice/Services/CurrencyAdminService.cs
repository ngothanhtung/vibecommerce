using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using VibeCommerce.Infrastructure;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Module.Core.BackOffice.ViewModels;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Core.Models;

namespace VibeCommerce.Module.Core.BackOffice.Services;

/// <summary>
/// The currencies shoppers can see prices in (admin "Hệ thống > Tiền tệ"; read by <see cref="StoreCurrencies"/>). What the
/// store charges in is set by the setup wizard and the settings page.
/// </summary>
public interface ICurrencyAdminService
{
    CurrencySettingsVm Get();

    Task<Result> Save(CurrencySettingsForm form);
}

public class CurrencyAdminService(IRepositoryWithTypedId<AppSetting, string> appSettingRepository, IConfiguration configuration) : ICurrencyAdminService
{
    private readonly IRepositoryWithTypedId<AppSetting, string> _appSettingRepository = appSettingRepository;
    private readonly IConfiguration _configuration = configuration;

    public CurrencySettingsVm Get()
    {
        var currencies = StoreCurrencies.Read(_configuration);
        var hasRates = !string.IsNullOrEmpty(_configuration[StoreCurrencies.RateBaseKey]);
        return new(
            currencies.Store.Code,
            [.. currencies.All.Select(x => new CurrencyRow(x.Code, x.Culture, x.DecimalPlaces, x.IsStore, currencies.Enabled.Contains(x), x.Rate, x.RoundTo, !x.IsStore && !hasRates, x.Symbol))],
            [.. GlobalConfiguration.Cultures.Where(x => x.IsEnabled).Select(x => new LanguageCurrencyRow(x.Id, x.Name, currencies.OfLanguage(x.Id)?.Code))]);
    }

    public async Task<Result> Save(CurrencySettingsForm form)
    {
        var store = StoreCurrencies.Read(_configuration).Store.Code;
        if (StoreCurrency.FindByCode(store) == null)
        {
            return Result.Fail("The store's currency cannot be converted yet.");
        }

        // Someone changed the store's currency while the page was open: the rates typed are against the old one.
        if (!string.Equals(form?.StoreCode, store, StringComparison.OrdinalIgnoreCase))
        {
            return Result.Fail("The store's currency has just changed. Reload the page and enter the rates again.");
        }

        var rows = (form.Currencies ?? []).Where(x => !string.Equals(x.Code, store, StringComparison.OrdinalIgnoreCase)).ToList();
        if (rows.Any(x => StoreCurrency.FindByCode(x.Code) == null) || rows.DistinctBy(x => x.Code.ToUpperInvariant()).Count() != rows.Count)
        {
            return Result.Fail("The currency list is not valid.");
        }

        if (rows.Any(x => x.Rate is <= 0 or > 1_000_000_000))
        {
            return Result.Fail("Rates must be greater than 0.");
        }

        if (rows.Any(x => x.RoundTo is < 0 or > 1_000_000))
        {
            return Result.Fail("The rounding is not valid.");
        }

        var enabled = rows.Where(x => x.IsEnabled).Select(x => StoreCurrency.FindByCode(x.Code).Code).ToList();
        var languages = (form.Languages ?? []).Where(x => GlobalConfiguration.Cultures.Any(c => c.Id == x.Id)).DistinctBy(x => x.Id).ToList();
        string LanguageCurrency(string code) => string.IsNullOrEmpty(code) || string.Equals(code, store, StringComparison.OrdinalIgnoreCase) ? "" : code.ToUpperInvariant();
        if (languages.Any(x => LanguageCurrency(x.CurrencyCode) is { Length: > 0 } code && !enabled.Contains(code)))
        {
            return Result.Fail("The default currency of a language must be one that is on.");
        }

        // The store's own currency goes in too: it stays on the list when the store later charges in another one.
        var values = new Dictionary<string, string>
        {
            [StoreCurrencies.EnabledKey] = string.Join(',', enabled.Prepend(store)),
            [StoreCurrencies.RateBaseKey] = store
        };
        foreach (var row in rows)
        {
            var code = StoreCurrency.FindByCode(row.Code).Code;
            values[StoreCurrencies.RatePrefix + code] = row.Rate.ToString(CultureInfo.InvariantCulture);
            values[StoreCurrencies.RoundToPrefix + code] = row.RoundTo.ToString(CultureInfo.InvariantCulture);
        }

        foreach (var language in languages)
        {
            values[StoreCurrencies.LanguagePrefix + language.Id] = LanguageCurrency(language.CurrencyCode);
        }

        var keys = values.Keys.ToList();
        var existing = await _appSettingRepository.Query().Where(x => keys.Contains(x.Id)).ToDictionaryAsync(x => x.Id);
        foreach (var (key, value) in values)
        {
            if (existing.TryGetValue(key, out var row))
            {
                row.Value = value;
            }
            else
            {
                _appSettingRepository.Add(new AppSetting(key) { Module = "Core", IsVisibleInCommonSettingPage = false, Value = value });
            }
        }

        await _appSettingRepository.SaveChangesAsync();
        ((IConfigurationRoot)_configuration).Reload();
        return Result.Ok();
    }
}
