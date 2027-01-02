using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Text;
using System.Threading.Tasks;
using System.Xml.Linq;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Routing;
using Xunit;

namespace VibeCommerce.ArchitectureTests;

/// <summary>The API reference (OpenAPI) is made from the code, so every action says what it does and what it answers.</summary>
public class ApiReferenceTests
{
    private static IEnumerable<MethodInfo> Actions(string layer)
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir != null && !File.Exists(Path.Combine(dir.FullName, "VibeCommerce.sln")))
        {
            dir = dir.Parent;
        }

        return Directory.GetDirectories(Path.Combine(dir!.FullName, "src", layer, "Modules"), "VibeCommerce.Module.*")
            .Where(d => Directory.GetFiles(d, "*.csproj").Length > 0)
            .SelectMany(d => Assembly.Load(Path.GetFileName(d)).GetTypes())
            .Where(t => typeof(ControllerBase).IsAssignableFrom(t))
            .SelectMany(t => t.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly))
            .Where(m => m.GetCustomAttributes<HttpMethodAttribute>().Any())
            .Where(m => m.GetCustomAttribute<ApiExplorerSettingsAttribute>()?.IgnoreApi != true && m.DeclaringType!.GetCustomAttribute<ApiExplorerSettingsAttribute>()?.IgnoreApi != true);
    }

    [Theory]
    [InlineData("BackOfficeApi")]
    [InlineData("FrontStoreApi")]
    [InlineData("FrontStorePosApi")]
    public void Every_action_has_a_summary(string layer)
    {
        var summaries = new Dictionary<Assembly, HashSet<string>>();
        var offenders = Actions(layer).Where(m =>
        {
            var assembly = m.DeclaringType!.Assembly;
            if (!summaries.TryGetValue(assembly, out var names))
            {
                // "M:Namespace.Controller.Action(System.Int64,…)": overloads are counted by name.
                names = [.. XDocument.Load(Path.ChangeExtension(assembly.Location, ".xml")).Descendants("member")
                    .Where(x => !string.IsNullOrWhiteSpace(x.Element("summary")?.Value))
                    .Select(x => x.Attribute("name")!.Value)];
                summaries[assembly] = names;
            }

            var id = new StringBuilder("M:").Append(m.DeclaringType.FullName!.Replace('+', '.')).Append('.').Append(m.Name).ToString();
            var overloads = m.DeclaringType.GetMethods().Count(x => x.Name == m.Name && x.GetCustomAttributes<HttpMethodAttribute>().Any());
            return names.Count(x => x == id || x.StartsWith(id + "(", StringComparison.Ordinal)) < overloads;
        }).Select(m => $"{m.DeclaringType!.Name}.{m.Name}").Distinct().ToList();
        Assert.Empty(offenders);
    }

    [Theory]
    [InlineData("BackOfficeApi")]
    [InlineData("FrontStoreApi")]
    [InlineData("FrontStorePosApi")]
    public void Every_action_declares_its_successful_answer(string layer)
    {
        // [ProducesResponseType<T>(200)]; not needed when the action returns the type itself and declares no other answer.
        var offenders = Actions(layer).Where(m =>
        {
            var declared = m.GetCustomAttributes<ProducesResponseTypeAttribute>().ToList();
            return !declared.Any(x => x.StatusCode is >= 200 and < 300) && (declared.Count > 0 || Result(m.ReturnType) == typeof(IActionResult));
        }).Select(m => $"{m.DeclaringType!.Name}.{m.Name}").ToList();
        Assert.Empty(offenders);

        static Type Result(Type type) => type.IsGenericType && type.GetGenericTypeDefinition() == typeof(Task<>) ? type.GetGenericArguments()[0] : type;
    }
}
