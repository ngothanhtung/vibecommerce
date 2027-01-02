using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using System.Text.Encodings.Web;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.BackOffice.Security;
using VibeCommerce.Module.Core.BackOffice.Services;
using VibeCommerce.Module.Core.BackOffice.ViewModels;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Core.Security;
using Xunit;

namespace VibeCommerce.IntegrationTests.BackOffice;

/// <summary>API keys act for their owner and never do more than the key and the owner may both do.</summary>
[Collection(PosCollection.Name)]
public class ApiKeyTests(PosApiFactory factory)
{
    private sealed class Staff(User user, IReadOnlySet<string> permissions) : IBackOfficeContext
    {
        public bool IsAdministrator => false;
        public Task<User> GetUser() => Task.FromResult(user);
        public Task<bool> Can(string permission) => Task.FromResult(PermissionNames.Satisfies(permissions, permission));
        public Task<IReadOnlySet<string>> GetPermissions() => Task.FromResult(permissions);
    }

    private static PermissionService Permission(IServiceProvider services) =>
        new(services.GetRequiredService<VibeDbContext>(), services.GetRequiredService<IMemoryCache>(), [new StandardPermissionProvider()]);

    private static async Task<ClaimsPrincipal> SignIn(IServiceProvider services, string key)
    {
        var handler = new ApiKeyAuthenticationHandler(services.GetRequiredService<IOptionsMonitor<AuthenticationSchemeOptions>>(), services.GetRequiredService<ILoggerFactory>(),
            UrlEncoder.Default, services.GetRequiredService<VibeDbContext>(), Permission(services));
        var context = new DefaultHttpContext { RequestServices = services };
        context.Request.Headers.Authorization = "Bearer " + key;
        await handler.InitializeAsync(new AuthenticationScheme(ApiKeys.Scheme, null, typeof(ApiKeyAuthenticationHandler)), context);
        return (await handler.AuthenticateAsync()).Principal;
    }

    private static async Task<(User User, Role Role)> StaffMember(IServiceProvider services, params string[] permissions)
    {
        var db = services.GetRequiredService<VibeDbContext>();
        var name = TestData.Unique("api-staff");
        var role = new Role { Name = name, NormalizedName = name.ToUpperInvariant(), Scope = AccountType.Staff };
        var email = name + "@example.com";
        var user = new User { UserName = email, NormalizedUserName = email.ToUpperInvariant(), Email = email, FullName = name, AccountType = AccountType.Staff, IsActive = true, SecurityStamp = Guid.NewGuid().ToString() };
        db.AddRange(role, user);
        await db.SaveChangesAsync();
        db.Add(new UserRole { RoleId = role.Id, UserId = user.Id });
        db.AddRange(permissions.Select(x => new IdentityRoleClaim<long> { RoleId = role.Id, ClaimType = PermissionNames.ClaimType, ClaimValue = x }));
        await db.SaveChangesAsync();
        services.GetRequiredService<IMemoryCache>().Remove(PermissionNames.CacheKey);
        return (user, role);
    }

    [Fact]
    public async Task A_key_gets_what_both_it_and_its_owner_may_do()
    {
        await factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            var (owner, role) = await StaffMember(services, Permissions.OrdersManage, Permissions.ProductsManage, Permissions.StaffManage, Permissions.IntegrationsManage);
            var mine = await Permission(services).GetGrantedForRoles([role.NormalizedName]);
            var service = services.New<ApiKeyAdminService>(new Staff(owner, mine), Permission(services));

            // Not given: what the owner lacks, and what keys never do.
            var offered = (await service.GetPermissions()).SelectMany(x => x.Permissions).Select(x => x.Name).ToList();
            Assert.Equal([Permissions.OrdersView, Permissions.OrdersManage, Permissions.ProductsManage], offered);
            foreach (var permission in new[] { Permissions.CustomersView, Permissions.StaffManage, Permissions.IntegrationsManage, "no.such" })
            {
                Assert.Equal(ApiKeyAdminService.NotYours, (await service.Create(new ApiKeyForm { Name = "x", Permissions = [permission] })).Error);
            }

            Assert.Equal(ApiKeyAdminService.ExpiryPast, (await service.Create(new ApiKeyForm { Name = "x", Permissions = [Permissions.OrdersView], ExpiresOn = DateTimeOffset.UtcNow.AddMinutes(-1) })).Error);

            var (id, key) = (await service.Create(new ApiKeyForm { Name = "MISA", Permissions = [Permissions.OrdersManage, Permissions.ProductsManage] })).Value;
            Assert.StartsWith("vbk_", key);
            Assert.DoesNotContain(key, (await db.Set<ApiKey>().AsNoTracking().SingleAsync(x => x.Id == id)).Hash);

            var principal = await SignIn(services, key);
            Assert.Equal((owner.Id.ToString(), AccountAudiences.Staff), (principal.FindFirstValue(ClaimTypes.NameIdentifier), AccountAudiences.Of(principal)));
            Assert.Equal([Permissions.ProductsManage, "catalog.products.view", Permissions.OrdersManage, Permissions.OrdersView], (await Permission(services).GetGranted(principal)).Order());
            Assert.Equal(id, (await service.GetList()).Single(x => x.LastUsedOn != null && x.Id == id).Id);

            // The owner loses the orders: so does the key.
            await db.Set<IdentityRoleClaim<long>>().Where(x => x.RoleId == role.Id && x.ClaimValue == Permissions.OrdersManage).ExecuteDeleteAsync();
            services.GetRequiredService<IMemoryCache>().Remove(PermissionNames.CacheKey);
            Assert.DoesNotContain(Permissions.OrdersView, await Permission(services).GetGranted(await SignIn(services, key)));

            // Someone else may take the key away but not change it.
            var admin = await db.Set<User>().SingleAsync(x => x.Id == TestData.AdminId);
            var other = services.New<ApiKeyAdminService>(new Staff(admin, mine), Permission(services));
            Assert.Equal(ApiKeyAdminService.NotOwner, (await other.Update(id, new ApiKeyForm { Name = "y", Permissions = [Permissions.OrdersView] })).Error);

            owner.IsActive = false;
            await db.SaveChangesAsync();
            Assert.Null(await SignIn(services, key));
            owner.IsActive = true;
            await db.SaveChangesAsync();
            Assert.NotNull(await SignIn(services, key));
            await db.Set<ApiKey>().Where(x => x.Id == id).ExecuteUpdateAsync(s => s.SetProperty(x => x.ExpiresOn, DateTimeOffset.UtcNow.AddSeconds(-1)));
            Assert.Null(await SignIn(services, key));
            Assert.True((await other.Delete(id)).Success);
            Assert.Null(await SignIn(services, key));
            Assert.Null(await SignIn(services, "vbk_wrong"));
        });
    }

    [Fact]
    public async Task A_key_of_the_administrator_is_not_the_administrator()
    {
        await factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            var admin = await db.Set<User>().SingleAsync(x => x.Id == TestData.AdminId);
            var all = await Permission(services).GetGrantedForRoles([PermissionService.AdminRoleNormalized]);
            var service = services.New<ApiKeyAdminService>(new Staff(admin, all), Permission(services));
            var created = (await service.Create(new ApiKeyForm { Name = "ERP", Permissions = [Permissions.InventoryView] })).Value;
            // Even a row changed by hand does not reach what keys never do.
            await db.Set<ApiKey>().Where(x => x.Id == created.Id).ExecuteUpdateAsync(s => s.SetProperty(x => x.Permissions, new List<string> { Permissions.InventoryView, Permissions.StaffManage }));
            var principal = await SignIn(services, created.Key);
            Assert.False(principal.IsInRole(PermissionService.AdminRole));
            Assert.Equal([Permissions.InventoryView], await Permission(services).GetGranted(principal));
            await service.Delete(created.Id);
        });
    }
}
