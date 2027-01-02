using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json.Nodes;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Core.Services;

namespace VibeCommerce.Module.Core.BackOffice.Services;

/// <param name="Data">What the line shows, per kind (names, amounts).</param>
/// <param name="IsNew">Written since the staff member last opened the bell.</param>
public record StaffNotificationItem(long Id, string Kind, long EntityId, JsonNode Data, DateTimeOffset CreatedOn, bool IsNew);

public record StaffNotificationList(IList<StaffNotificationItem> Items, int UnseenCount);

/// <summary>The bell of the back office: what the signed-in staff member may see, by their permissions.</summary>
public interface INotificationAdminService
{
    /// <summary>The newest notifications (at most 30) and how many are unseen.</summary>
    Task<StaffNotificationList> GetLatest();

    /// <summary>Everything up to <paramref name="id"/> has been seen.</summary>
    Task MarkSeen(long id);
}

public class NotificationAdminService(
    IRepository<StaffNotification> notificationRepository,
    IRepository<StaffNotificationState> stateRepository,
    IBackOfficeContext backOffice) : INotificationAdminService
{
    private const int ListSize = 30;

    private readonly IRepository<StaffNotification> _notificationRepository = notificationRepository;
    private readonly IRepository<StaffNotificationState> _stateRepository = stateRepository;
    private readonly IBackOfficeContext _backOffice = backOffice;

    public async Task<StaffNotificationList> GetLatest()
    {
        var user = await _backOffice.GetUser();
        var permissions = await _backOffice.GetPermissions();
        var kinds = StaffNotificationKinds.Permissions
            .Where(x => _backOffice.IsAdministrator || PermissionNames.Satisfies(permissions, x.Value))
            .Select(x => x.Key)
            .ToList();
        var lastSeen = await _stateRepository.Query().Where(x => x.UserId == user.Id).Select(x => (long?)x.LastSeenId).FirstOrDefaultAsync();

        // What happened before the account existed is not news to it.
        var visible = _notificationRepository.Query().Where(x => kinds.Contains(x.Kind) && x.CreatedOn >= user.CreatedOn);
        var rows = await visible.OrderByDescending(x => x.Id).Take(ListSize).ToListAsync();
        var seen = lastSeen ?? 0;
        var unseen = await visible.CountAsync(x => x.Id > seen);
        return new StaffNotificationList(
            [.. rows.Select(x => new StaffNotificationItem(x.Id, x.Kind, x.EntityId, string.IsNullOrEmpty(x.Data) ? null : JsonNode.Parse(x.Data), x.CreatedOn, x.Id > seen))],
            unseen);
    }

    public async Task MarkSeen(long id)
    {
        var user = await _backOffice.GetUser();
        // Never past the newest one: a wrong id would hide what comes next.
        var newest = await _notificationRepository.Query().MaxAsync(x => (long?)x.Id) ?? 0;
        id = Math.Min(id, newest);
        var state = await _stateRepository.Query().FirstOrDefaultAsync(x => x.UserId == user.Id);
        if (state == null)
        {
            state = new StaffNotificationState { UserId = user.Id };
            _stateRepository.Add(state);
        }

        state.LastSeenId = Math.Max(state.LastSeenId, id);
        try
        {
            await _stateRepository.SaveChangesAsync();
        }
        catch (DbUpdateException)
        {
            // Two tabs opened the bell at the same moment: the other one has written the row.
        }
    }
}
