using System;
using System.Collections.Generic;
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
/// their own services; this one holds the wizard's state and the time zone (the
/// currency comes with the sample data and is changed on the settings page).
/// </summary>
public interface ISetupAdminService
{
    Task<SetupState> GetState();

    Task<Result> SaveTimeZone(SetupTimeZoneForm form);

    /// <summary>Administrators are not sent to the wizard any more.</summary>
    Task Complete();
}

public class SetupAdminService(IRepositoryWithTypedId<AppSetting, string> appSettingRepository, IRepository<Entity> entityRepository,
    IConfiguration configuration, IBackOfficeContext backOffice, UserManager<User> userManager) : ISetupAdminService
{
    private const string TimeZoneKey = "Global.TimeZoneId";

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
        _configuration[TimeZoneKey] ?? StoreTime.DefaultTimeZoneId);

    public async Task<Result> SaveTimeZone(SetupTimeZoneForm form)
    {
        if (string.IsNullOrWhiteSpace(form?.TimeZoneId) || !TimeZoneInfo.TryFindSystemTimeZoneById(form.TimeZoneId, out _))
        {
            return Result.Fail("Hãy chọn múi giờ của cửa hàng.");
        }

        await Save(new Dictionary<string, string> { [TimeZoneKey] = form.TimeZoneId }, isVisible: true);
        return Result.Ok();
    }

    public Task Complete() => Save(new Dictionary<string, string> { [FirstRunSetup.PendingKey] = "false" }, isVisible: false);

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
