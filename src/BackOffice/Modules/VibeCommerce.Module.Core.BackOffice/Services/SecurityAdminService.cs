using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using VibeCommerce.Infrastructure;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Infrastructure.Events;
using VibeCommerce.Infrastructure.Web.SmartTable;
using VibeCommerce.Module.Core.BackOffice.ViewModels;
using VibeCommerce.Module.Core.Events;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Core.Services;

namespace VibeCommerce.Module.Core.BackOffice.Services;

/// <summary>Back-office security: the settings (two-step sign-in for staff, audit log retention) and the audit log.</summary>
public interface ISecurityAdminService
{
    SecuritySettings GetSettings();

    Task<Result> SaveSettings(SecuritySettings settings);

    SmartTableResult<AuditLogItem> GetAuditLog(SmartTableParam param);
}

public class SecurityAdminService(IRepositoryWithTypedId<AppSetting, string> appSettingRepository, IRepository<AuditLog> auditLogRepository,
    IConfiguration configuration, IBackOfficeContext backOfficeContext, IDomainEventPublisher events) : ISecurityAdminService
{
    private readonly IRepositoryWithTypedId<AppSetting, string> _appSettingRepository = appSettingRepository;
    private readonly IRepository<AuditLog> _auditLogRepository = auditLogRepository;
    private readonly IConfiguration _configuration = configuration;
    private readonly IBackOfficeContext _backOfficeContext = backOfficeContext;
    private readonly IDomainEventPublisher _events = events;

    public SecuritySettings GetSettings() => SecuritySettings.Read(_configuration);

    public async Task<Result> SaveSettings(SecuritySettings settings)
    {
        if (settings == null)
        {
            return Result.Fail("The settings data is missing.");
        }

        if (settings.AuditLogRetentionDays is < 30 or > 3650)
        {
            return Result.Fail("The audit log must be kept between 30 and 3650 days.");
        }

        // Otherwise the requirement would lock the person turning it on out of this very page.
        var startsRequiring = settings.RequireStaffTwoFactor && !GetSettings().RequireStaffTwoFactor;
        if (startsRequiring && !(await _backOfficeContext.GetUser()).TwoFactorEnabled)
        {
            return Result.Fail("Turn on two-step sign-in for your own account before requiring it for all staff.");
        }

        var existing = await _appSettingRepository.Query().Where(x => x.Id.StartsWith(SecuritySettings.Prefix)).ToDictionaryAsync(x => x.Id);
        foreach (var (key, value) in settings.ToAppSettings())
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
        if (startsRequiring)
        {
            await _events.Publish(new StaffAccessChanged());
        }

        return Result.Ok();
    }

    public SmartTableResult<AuditLogItem> GetAuditLog(SmartTableParam param)
    {
        var query = _auditLogRepository.Query();
        var filter = param.ReadFilter<AuditLogGridFilter>();
        if (!string.IsNullOrWhiteSpace(filter.Search))
        {
            var byEmail = query.WhereContainsText(x => x.UserEmail, filter.Search).Select(x => x.Id);
            var byRequest = query.WhereContainsText(x => x.Request, filter.Search).Select(x => x.Id);
            var byDescription = query.WhereContainsText(x => x.Description, filter.Search).Select(x => x.Id);
            query = query.Where(x => byEmail.Contains(x.Id) || byRequest.Contains(x.Id) || byDescription.Contains(x.Id));
        }

        if (filter.UserId is { } userId)
        {
            query = query.Where(x => x.UserId == userId);
        }

        if (filter.Kind.Count > 0)
        {
            var auth = filter.Kind.Contains("auth");
            var changes = filter.Kind.Contains("changes");
            if (auth != changes)
            {
                query = auth ? query.Where(x => x.Action.StartsWith("auth.")) : query.Where(x => !x.Action.StartsWith("auth."));
            }
        }

        if (filter.Result.Count > 0)
        {
            var ok = filter.Result.Contains("ok");
            var failed = filter.Result.Contains("failed");
            if (ok != failed)
            {
                // Sign-in failures have no status code; their action names say it.
                query = ok
                    ? query.Where(x => (x.StatusCode == null || x.StatusCode < 400) && !x.Action.EndsWith("-failed") && x.Action != "auth.locked-out")
                    : query.Where(x => x.StatusCode >= 400 || x.Action.EndsWith("-failed") || x.Action == "auth.locked-out");
            }
        }

        query = query.WhereInDateRange(x => x.CreatedOn, filter.Created);
        return query.ToSmartTableResult(param, x => new AuditLogItem(x.Id, x.CreatedOn, x.UserId, x.UserEmail, x.Action, x.EntityType, x.EntityId,
            x.Description, x.Request, x.StatusCode, x.IpAddress));
    }
}
