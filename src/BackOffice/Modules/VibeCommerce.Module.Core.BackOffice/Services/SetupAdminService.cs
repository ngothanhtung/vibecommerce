using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using VibeCommerce.Infrastructure;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Module.Core.BackOffice.ViewModels;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Core.Models;

namespace VibeCommerce.Module.Core.BackOffice.Services;

/// <summary>
/// The setup wizard of a new store (admin /setup). Languages, sample data, themes, payments and email are saved through
/// their own services; this one holds the wizard's state and the currency and time zone.
/// </summary>
public interface ISetupAdminService
{
    Task<SetupState> GetState();

    Task<Result> SaveRegion(SetupRegionForm form);

    /// <summary>Administrators are not sent to the wizard any more.</summary>
    Task Complete();
}

public class SetupAdminService(IRepositoryWithTypedId<AppSetting, string> appSettingRepository, IRepository<Entity> entityRepository,
    IConfiguration configuration, IBackOfficeContext backOffice, UserManager<User> userManager) : ISetupAdminService
{
    private const string CurrencyCultureKey = "Global.CurrencyCulture";
    private const string CurrencyDecimalPlaceKey = "Global.CurrencyDecimalPlace";
    private const string TimeZoneKey = "Global.TimeZoneId";
    private const int MaxDecimalPlaces = 4;

    private readonly IRepositoryWithTypedId<AppSetting, string> _appSettingRepository = appSettingRepository;
    private readonly IRepository<Entity> _entityRepository = entityRepository;
    private readonly IConfiguration _configuration = configuration;
    private readonly IBackOfficeContext _backOffice = backOffice;
    private readonly UserManager<User> _userManager = userManager;

    public async Task<SetupState> GetState() => new(
        FirstRunSetup.IsPending(_configuration),
        // Every product has a slug row; the catalog module is not referenced from here.
        await _entityRepository.Query().AnyAsync(x => x.EntityTypeId == "Product"),
        await _userManager.CheckPasswordAsync(await _backOffice.GetUser(), DefaultAdmin.Password),
        _configuration[CurrencyCultureKey],
        _configuration.GetValue(CurrencyDecimalPlaceKey, 0),
        _configuration[TimeZoneKey] ?? StoreTime.DefaultTimeZoneId);

    public async Task<Result> SaveRegion(SetupRegionForm form)
    {
        var culture = FindCulture(form?.CurrencyCulture);
        if (culture == null)
        {
            return Result.Fail("Hãy chọn tiền tệ của cửa hàng.");
        }

        if (form.CurrencyDecimalPlace is < 0 or > MaxDecimalPlaces)
        {
            return Result.Fail($"Số chữ số thập phân của giá phải từ 0 đến {MaxDecimalPlaces}.");
        }

        if (string.IsNullOrWhiteSpace(form.TimeZoneId) || !TimeZoneInfo.TryFindSystemTimeZoneById(form.TimeZoneId, out _))
        {
            return Result.Fail("Hãy chọn múi giờ của cửa hàng.");
        }

        await Save(new Dictionary<string, string>
        {
            [CurrencyCultureKey] = culture.Name,
            [CurrencyDecimalPlaceKey] = form.CurrencyDecimalPlace.ToString(CultureInfo.InvariantCulture),
            [TimeZoneKey] = form.TimeZoneId
        }, isVisible: true);
        return Result.Ok();
    }

    public Task Complete() => Save(new Dictionary<string, string> { [FirstRunSetup.PendingKey] = "false" }, isVisible: false);

    private static CultureInfo FindCulture(string name)
    {
        try
        {
            var culture = string.IsNullOrWhiteSpace(name) ? null : CultureInfo.GetCultureInfo(name, predefinedOnly: true);
            return culture is { IsNeutralCulture: false } ? culture : null;
        }
        catch (CultureNotFoundException)
        {
            return null;
        }
    }

    private async Task Save(Dictionary<string, string> values, bool isVisible)
    {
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
                _appSettingRepository.Add(new AppSetting(key) { Module = "Core", IsVisibleInCommonSettingPage = isVisible, Value = value });
            }
        }

        await _appSettingRepository.SaveChangesAsync();
        ((IConfigurationRoot)_configuration).Reload();
    }
}
