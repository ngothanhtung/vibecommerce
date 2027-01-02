using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Cryptography;
using System.Threading.Tasks;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using VibeCommerce.Infrastructure;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.BackOffice.Security;
using VibeCommerce.Module.Core.BackOffice.ViewModels;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Core.Security;

namespace VibeCommerce.Module.Core.BackOffice.Services;

/// <summary>Keys other software calls the admin API with. A key acts for the staff member who made it (see <see cref="ApiKeyAuthenticationHandler"/>).</summary>
public interface IApiKeyAdminService
{
    /// <summary>Permissions the signed-in staff member may give to a key, by group.</summary>
    Task<IReadOnlyList<PermissionGroup>> GetPermissions();

    Task<IList<ApiKeyItem>> GetList();

    Task<Result<ApiKeyCreated>> Create(ApiKeyForm model);

    /// <summary>Name, permissions and expiry; only by the owner, whose permissions limit the key.</summary>
    Task<Result> Update(long id, ApiKeyForm model);

    /// <summary>The key stops working at once. Anyone who manages keys may do it.</summary>
    Task<Result> Delete(long id);
}

public class ApiKeyAdminService(VibeDbContext dbContext, IPermissionService permissions, IBackOfficeContext backOffice) : IApiKeyAdminService
{
    public const string NothingGiven = "Pick at least one permission for the key.";
    public const string NotYours = "You can only give a key permissions you hold yourself.";
    public const string ExpiryPast = "The expiry date must be in the future.";
    public const string NotOwner = "Only the person who made the key can change it.";

    private readonly VibeDbContext _dbContext = dbContext;
    private readonly IPermissionService _permissions = permissions;
    private readonly IBackOfficeContext _backOffice = backOffice;

    public async Task<IReadOnlyList<PermissionGroup>> GetPermissions()
    {
        var mine = await _backOffice.GetPermissions();
        return [.. _permissions.Catalog.Where(x => MayGive(x.Name, mine)).GroupBy(x => x.Group)
            .Select(g => new PermissionGroup(g.Key, [.. g.Select(x => new PermissionItem(x.Name, x.Label, x.Description))]))];
    }

    public async Task<IList<ApiKeyItem>> GetList()
    {
        var userId = (await _backOffice.GetUser()).Id;
        var now = DateTimeOffset.UtcNow;
        var keys = await _dbContext.Set<ApiKey>().AsNoTracking().OrderByDescending(x => x.Id)
            .Select(x => new { Key = x, x.User.FullName, Works = x.User.IsActive && !x.User.IsDeleted && x.User.AccountType == AccountType.Staff })
            .ToListAsync();
        return [.. keys.Select(x => new ApiKeyItem(x.Key.Id, x.Key.Name, x.Key.Start, x.Key.Permissions, x.FullName, x.Key.CreatedOn, x.Key.ExpiresOn,
            x.Key.LastUsedOn, x.Key.LastUsedIp, x.Works && (x.Key.ExpiresOn == null || x.Key.ExpiresOn > now), x.Key.UserId == userId))];
    }

    public async Task<Result<ApiKeyCreated>> Create(ApiKeyForm model)
    {
        if (await Check(model, null) is { } error)
        {
            return Result.Fail<ApiKeyCreated>(error);
        }

        var text = ApiKeys.Prefix + WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));
        var key = new ApiKey
        {
            Name = model.Name.Trim(),
            Start = text[..10],
            Hash = ApiKeyAuthenticationHandler.Hash(text),
            UserId = (await _backOffice.GetUser()).Id,
            Permissions = Ordered(model.Permissions),
            ExpiresOn = model.ExpiresOn
        };
        _dbContext.Add(key);
        await _dbContext.SaveChangesAsync();
        return Result.Ok(new ApiKeyCreated(key.Id, text));
    }

    public async Task<Result> Update(long id, ApiKeyForm model)
    {
        var key = await _dbContext.Set<ApiKey>().FirstOrDefaultAsync(x => x.Id == id);
        if (key == null)
        {
            return Result.Fail(ResultErrors.NotFound);
        }

        if (key.UserId != (await _backOffice.GetUser()).Id)
        {
            return Result.Fail(NotOwner);
        }

        if (await Check(model, key.ExpiresOn) is { } error)
        {
            return Result.Fail(error);
        }

        key.Name = model.Name.Trim();
        key.Permissions = Ordered(model.Permissions);
        key.ExpiresOn = model.ExpiresOn;
        await _dbContext.SaveChangesAsync();
        return Result.Ok();
    }

    public async Task<Result> Delete(long id) =>
        await _dbContext.Set<ApiKey>().Where(x => x.Id == id).ExecuteDeleteAsync() == 1 ? Result.Ok() : Result.Fail(ResultErrors.NotFound);

    private async Task<string> Check(ApiKeyForm model, DateTimeOffset? savedExpiry)
    {
        if (model.Permissions.Count == 0)
        {
            return NothingGiven;
        }

        var mine = await _backOffice.GetPermissions();
        if (model.Permissions.Any(x => !_permissions.IsKnown(x) || !MayGive(x, mine)))
        {
            return NotYours;
        }

        // An expired key may be renamed without reviving it.
        return model.ExpiresOn is { } expiry && expiry <= DateTimeOffset.UtcNow && expiry != savedExpiry ? ExpiryPast : null;
    }

    private static bool MayGive(string permission, IReadOnlySet<string> mine) =>
        !ApiKeyAuthenticationHandler.NotForKeys(permission) && PermissionNames.Satisfies(mine, permission);

    private List<string> Ordered(IList<string> permissions) => [.. _permissions.Catalog.Select(x => x.Name).Where(permissions.Contains)];
}
