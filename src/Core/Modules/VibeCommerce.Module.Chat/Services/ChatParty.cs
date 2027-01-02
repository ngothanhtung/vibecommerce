using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Chat.Models;
using VibeCommerce.Module.Chat.Security;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Core.Security;
using VibeCommerce.Module.Core.Services;

namespace VibeCommerce.Module.Chat.Services;

/// <summary>
/// Somebody using the chat, as the database says right now. Made anew for every command and every delivery: a connection
/// outlives roles, accounts and sessions, so nothing is decided on what was true when it opened.
/// </summary>
/// <param name="HistoryFrom">Guests: conversations whose last message is older are out of reach. Null = all of them.</param>
public sealed record ChatParty(long UserId, ParticipantKind Kind, string Name, bool IsGuest = false, DateTimeOffset? HistoryFrom = null,
    bool CanView = false, bool CanHandle = false, bool CanManage = false)
{
    /// <summary>May read the messages (and, for staff, the notes).</summary>
    public bool CanRead(Conversation conversation) => Kind == ParticipantKind.Customer
        ? conversation.CustomerId == UserId && (HistoryFrom == null || conversation.LastMessageOn >= HistoryFrom)
        : CanManage || (CanHandle && conversation.AssignedAgentId == UserId);

    /// <summary>May write, mark as read and show as typing: the customer, and the one staff member in charge.</summary>
    public bool CanWrite(Conversation conversation) => Kind == ParticipantKind.Customer
        ? CanRead(conversation)
        : CanHandle && conversation.AssignedAgentId == UserId;
}

public interface IChatAccess
{
    /// <summary>A customer or guest of the shop; null when the account is none, disabled or deleted (or a seller's, a shipper's, staff's).</summary>
    Task<ChatParty> GetCustomer(long userId);

    /// <summary>A staff member with at least one support permission; null otherwise.</summary>
    Task<ChatParty> GetAgent(long userId);

    Task<ChatParty> Get(long userId, ParticipantKind kind);

    /// <summary>Several people in two queries at most; who may not use the chat is missing.</summary>
    Task<IReadOnlyDictionary<(long UserId, ParticipantKind Kind), ChatParty>> GetAll(IReadOnlyCollection<(long UserId, ParticipantKind Kind)> people);

    /// <summary>Staff who may take conversations now: active, with the permission, and with two-step sign-in where the store asks for it.</summary>
    IQueryable<User> Agents();
}

public class ChatAccess(VibeDbContext dbContext, IConfiguration configuration) : IChatAccess
{
    private readonly VibeDbContext _dbContext = dbContext;
    private readonly IConfiguration _configuration = configuration;

    public Task<ChatParty> Get(long userId, ParticipantKind kind) => kind == ParticipantKind.Customer ? GetCustomer(userId) : GetAgent(userId);

    public async Task<ChatParty> GetCustomer(long userId) => (await Customers([userId])).FirstOrDefault();

    public async Task<ChatParty> GetAgent(long userId) => (await Agents([userId])).FirstOrDefault();

    public async Task<IReadOnlyDictionary<(long UserId, ParticipantKind Kind), ChatParty>> GetAll(IReadOnlyCollection<(long UserId, ParticipantKind Kind)> people)
    {
        List<long> Ids(ParticipantKind kind) => [.. people.Where(x => x.Kind == kind).Select(x => x.UserId)];
        List<ChatParty> found = [.. await Customers(Ids(ParticipantKind.Customer)), .. await Agents(Ids(ParticipantKind.Agent))];
        return found.ToDictionary(x => (x.UserId, x.Kind));
    }

    private async Task<List<ChatParty>> Customers(List<long> ids)
    {
        if (ids.Count == 0)
        {
            return [];
        }

        var users = await _dbContext.Set<User>().AsNoTracking()
            .Where(x => ids.Contains(x.Id) && x.AccountType == AccountType.Customer && x.IsActive && !x.IsDeleted)
            .Select(x => new { x.Id, x.FullName, x.Email })
            .ToListAsync();
        var guestsFrom = DateTimeOffset.UtcNow.AddHours(-ChatSettings.Read(_configuration).GuestHistoryHours);
        return [.. users.Select(x =>
        {
            var isGuest = ChatMapping.IsGuest(x.Email);
            return new ChatParty(x.Id, ParticipantKind.Customer, x.FullName, isGuest, isGuest ? guestsFrom : null);
        })];
    }

    private async Task<List<ChatParty>> Agents(List<long> ids)
    {
        if (ids.Count == 0)
        {
            return [];
        }

        var users = await Staff().Where(x => ids.Contains(x.Id))
            .Select(x => new
            {
                x.Id,
                x.FullName,
                IsAdmin = x.Roles.Any(r => r.Role.NormalizedName == PermissionService.AdminRoleNormalized),
                Permissions = _dbContext.Set<IdentityRoleClaim<long>>()
                    .Where(c => c.ClaimType == PermissionNames.ClaimType && c.ClaimValue.StartsWith("support.") && x.Roles.Any(r => r.RoleId == c.RoleId))
                    .Select(c => c.ClaimValue).ToList()
            })
            .ToListAsync();
        return [.. users.Select(x =>
        {
            var granted = PermissionNames.Expand(x.Permissions);
            return new ChatParty(x.Id, ParticipantKind.Agent, x.FullName,
                // Taking a waiting conversation starts with seeing it.
                CanView: x.IsAdmin || granted.Contains(SupportPermissions.View) || granted.Contains(SupportPermissions.Handle),
                CanHandle: x.IsAdmin || granted.Contains(SupportPermissions.Handle),
                CanManage: x.IsAdmin || granted.Contains(SupportPermissions.Manage));
        }).Where(x => x.CanView || x.CanHandle || x.CanManage)];
    }

    public IQueryable<User> Agents() => Staff().Where(x => x.Roles.Any(r => r.Role.NormalizedName == PermissionService.AdminRoleNormalized
        || _dbContext.Set<IdentityRoleClaim<long>>().Any(c => c.RoleId == r.RoleId && c.ClaimType == PermissionNames.ClaimType && c.ClaimValue == SupportPermissions.Handle)));

    private IQueryable<User> Staff()
    {
        var staff = _dbContext.Set<User>().AsNoTracking().Where(x => x.AccountType == AccountType.Staff && x.IsActive && !x.IsDeleted);
        return SecuritySettings.Read(_configuration).RequireStaffTwoFactor ? staff.Where(x => x.TwoFactorEnabled) : staff;
    }
}
