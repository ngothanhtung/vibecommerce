using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VibeCommerce.Infrastructure.Web.SmartTable;
using VibeCommerce.Module.Core.BackOffice.Services;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Core.Models;

namespace VibeCommerce.IntegrationTests.BackOffice;

/// <summary>Back-office services on the cash register host's database: that host does not load the back-office modules.</summary>
public static class BackOfficeServices
{
    /// <summary>Creates <typeparamref name="T"/> from the scope's services and <paramref name="given"/>; what neither has (PDF…) is null.</summary>
    public static T New<T>(this IServiceProvider services, params object[] given)
    {
        given = [.. given, new AdminContext(services)];
        var constructor = typeof(T).GetConstructors().Single();
        return (T)constructor.Invoke([.. constructor.GetParameters().Select(p => given.FirstOrDefault(p.ParameterType.IsInstanceOfType) ?? services.GetService(p.ParameterType))]);
    }

    public static SmartTableParam Grid(string name, object value) => new()
    {
        Pagination = new Pagination { Start = 0, Number = 50 },
        Sort = new Sort(),
        Search = new Search { PredicateObject = new System.Text.Json.Nodes.JsonObject { [name] = System.Text.Json.JsonSerializer.SerializeToNode(value) } }
    };

    private sealed class AdminContext(IServiceProvider services) : IBackOfficeContext
    {
        private readonly IServiceProvider _services = services;

        public bool IsAdministrator => true;

        public Task<User> GetUser() => _services.GetRequiredService<VibeDbContext>().Set<User>().SingleAsync(x => x.Id == TestData.AdminId);

        public Task<bool> Can(string permission) => Task.FromResult(true);

        public Task<IReadOnlySet<string>> GetPermissions() => Task.FromResult<IReadOnlySet<string>>(new HashSet<string>());
    }
}
