using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc.ApplicationModels;
using Microsoft.AspNetCore.Mvc.Controllers;
using Microsoft.AspNetCore.OpenApi;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.OpenApi;
using VibeCommerce.Infrastructure.Security;

namespace VibeCommerce.Hosting.OpenApi;

/// <summary>How clients of an API sign in and what its error answers look like.</summary>
public class VibeApiDescription
{
    public string Title { get; init; }

    public string Description { get; init; }

    /// <summary>Address of the API on a development machine.</summary>
    public string Server { get; init; }

    /// <summary>The schemes sent together on a request that needs an account, by name.</summary>
    public IReadOnlyDictionary<string, OpenApiSecurityScheme> AccountSchemes { get; init; }

    /// <summary>Schemes that may be sent instead of <see cref="AccountSchemes"/> (API keys), except where <see cref="NoApiKeysAttribute"/> refuses them.</summary>
    public IReadOnlyDictionary<string, OpenApiSecurityScheme> AlternativeSchemes { get; init; } = new Dictionary<string, OpenApiSecurityScheme>();

    /// <summary>Schemes also sent on requests without an account (the paired device of a cash register).</summary>
    public IReadOnlyDictionary<string, OpenApiSecurityScheme> ClientSchemes { get; init; } = new Dictionary<string, OpenApiSecurityScheme>();

    /// <summary>Paths that need nothing at all, not even <see cref="ClientSchemes"/>.</summary>
    public IReadOnlyList<string> OpenPaths { get; init; } = [];

    /// <summary>Endpoints without an authorization attribute need an account (a fallback policy closes the host).</summary>
    public bool ClosedByDefault { get; init; }

    /// <summary>Errors are ProblemDetails with a <c>code</c>; otherwise <c>{ error }</c>.</summary>
    public bool ProblemDetails { get; init; } = true;
}

/// <summary>
/// Shared OpenAPI document of the JSON API hosts. The texts come from the XML comments of the controllers and DTOs, the
/// answers from their <c>[ProducesResponseType]</c>; this adds what the code says elsewhere: sign-in, permissions, rate
/// limits, error bodies and groups. Call <c>AddOpenApi(options => options.AddVibeDocument(...))</c> in each host's
/// Program.cs (not in a helper): the package reads the XML comments of the project that contains the call and of its references.
/// </summary>
public static partial class VibeOpenApi
{
    private const string ErrorSchema = "ApiError";
    private const int LongTitle = 70;

    public static OpenApiOptions AddVibeDocument(this OpenApiOptions options, VibeApiDescription api)
    {
        options.AddOperationTransformer((operation, context, _) =>
        {
            Describe(operation, context, api);
            return Task.CompletedTask;
        });
        options.AddDocumentTransformer((document, context, _) =>
        {
            Describe(document, context, api);
            return Task.CompletedTask;
        });
        return options;
    }

    private static void Describe(OpenApiOperation operation, OpenApiOperationTransformerContext context, VibeApiDescription api)
    {
        var action = context.Description.ActionDescriptor as ControllerActionDescriptor;
        if (action != null)
        {
            operation.Tags = new HashSet<OpenApiTagReference> { new(TagName(action), context.Document) };
            operation.OperationId = $"{TagName(action).Replace(" ", "")}_{action.ActionName}";
        }

        SplitSummary(operation);
        var path = "/" + context.Description.RelativePath;
        var metadata = context.Description.ActionDescriptor.EndpointMetadata;
        var authorize = metadata.OfType<IAuthorizeData>().ToList();
        var needsAccount = !metadata.OfType<IAllowAnonymous>().Any() && (authorize.Count > 0 || api.ClosedByDefault);
        var needsClient = !api.OpenPaths.Contains(path);
        var schemes = (needsClient ? api.ClientSchemes.Keys : []).Concat(needsAccount ? api.AccountSchemes.Keys : []).ToList();
        if (schemes.Count > 0)
        {
            var requirement = new OpenApiSecurityRequirement();
            foreach (var scheme in schemes)
            {
                requirement[new OpenApiSecuritySchemeReference(scheme, context.Document)] = [];
            }

            operation.Security = [requirement];
            if (needsAccount && !metadata.OfType<NoApiKeysAttribute>().Any())
            {
                foreach (var scheme in api.AlternativeSchemes.Keys)
                {
                    operation.Security.Add(new OpenApiSecurityRequirement { [new OpenApiSecuritySchemeReference(scheme, context.Document)] = [] });
                }
            }
        }

        operation.Responses ??= [];
        var notes = new List<string>();
        if (needsAccount)
        {
            // Every policy must pass; inside one, any of its permissions is enough.
            var permissions = authorize.Where(x => x.Policy?.StartsWith(PermissionNames.PolicyPrefix, StringComparison.Ordinal) == true)
                .Select(x => string.Join(" or ", x.Policy[PermissionNames.PolicyPrefix.Length..].Split('|').Select(p => $"`{p}`")))
                .Distinct().ToList();
            if (permissions.Count > 0)
            {
                notes.Add($"Permission: {string.Join(", and ", permissions)}.");
                AddError(operation, context, api, "403", "The account does not hold the permission.");
            }
        }

        if (schemes.Count > 0)
        {
            AddError(operation, context, api, "401", needsAccount ? "Not signed in, or the session has ended." : "The device is not paired.");
        }

        if (metadata.OfType<EnableRateLimitingAttribute>().Any())
        {
            notes.Add("Rate limited: a few requests per minute.");
            operation.Responses.TryAdd("429", new OpenApiResponse { Description = "Too many requests: wait a minute." });
        }

        if (operation.RequestBody != null)
        {
            AddError(operation, context, api, "400", "The request is not valid.");
        }

        if (notes.Count > 0)
        {
            operation.Description = string.Join("\n\n", new[] { operation.Description }.Concat(notes).Where(x => !string.IsNullOrEmpty(x)));
        }

        // Declared errors without a body get the one the API answers with.
        foreach (var (code, response) in operation.Responses)
        {
            if (code[0] == '4' && code != "429" && response is OpenApiResponse { Content: null or { Count: 0 } } plain)
            {
                plain.Content = ErrorContent(context, api);
            }
        }
    }

    /// <summary>The first sentence of a comment is the title of the operation, the rest its description.</summary>
    private static void SplitSummary(OpenApiOperation operation)
    {
        if (string.IsNullOrEmpty(operation.Summary))
        {
            return;
        }

        var text = Whitespace().Replace(operation.Summary, " ").Trim();
        var end = SentenceEnd().Match(text);
        operation.Summary = (end.Success ? text[..end.Index] : text).TrimEnd('.', ':', ';');
        if (end.Success)
        {
            var rest = text[end.Index..].TrimStart('.', ':', ';', ' ');
            operation.Description = string.IsNullOrEmpty(operation.Description) ? rest : $"{rest}\n\n{operation.Description}";
        }

        // Titles are the menu of the reference: a long sentence is cut where its details start and read in full below.
        var details = operation.Summary.Length > LongTitle ? Details().Match(operation.Summary) : Match.Empty;
        if (details.Success)
        {
            operation.Description = string.IsNullOrEmpty(operation.Description) ? text : $"{operation.Summary}. {operation.Description}";
            operation.Summary = operation.Summary[..details.Index];
        }
    }

    private static void AddError(OpenApiOperation operation, OpenApiOperationTransformerContext context, VibeApiDescription api, string code, string description)
    {
        // The sign-in filters answer 401 and 403 of the back office with no body.
        var hasBody = api.ProblemDetails || code is not ("401" or "403");
        operation.Responses.TryAdd(code, new OpenApiResponse { Description = description, Content = hasBody ? ErrorContent(context, api) : null });
    }

    private static Dictionary<string, IOpenApiMediaType> ErrorContent(OpenApiOperationTransformerContext context, VibeApiDescription api) => new()
    {
        [api.ProblemDetails ? "application/problem+json" : "application/json"] = new OpenApiMediaType { Schema = new OpenApiSchemaReference(ErrorSchema, context.Document) }
    };

    private static void Describe(OpenApiDocument document, OpenApiDocumentTransformerContext context, VibeApiDescription api)
    {
        document.Info = new OpenApiInfo
        {
            Title = api.Title,
            Version = "v1",
            Description = api.Description,
            License = new OpenApiLicense { Name = "Apache 2.0", Identifier = "Apache-2.0" }
        };
        document.Servers = [new OpenApiServer { Url = api.Server, Description = "Development machine" }];
        foreach (var (name, scheme) in api.ClientSchemes.Concat(api.AccountSchemes).Concat(api.AlternativeSchemes))
        {
            document.AddComponent(name, scheme);
        }

        document.AddComponent(ErrorSchema, api.ProblemDetails ? ProblemSchema() : MessageSchema());

        // Operation ids are unique: overloads are told apart by their path parameters, then by their method.
        foreach (var same in Operations(document).GroupBy(x => x.Operation.OperationId).Where(x => x.Count() > 1).ToList())
        {
            foreach (var (path, operation) in same)
            {
                var parameters = PathParameter().Matches(path).Select(x => char.ToUpperInvariant(x.Groups[1].Value[0]) + x.Groups[1].Value[1..]);
                operation.OperationId += parameters.Any() ? "By" + string.Concat(parameters) : "All";
            }
        }

        foreach (var (method, operation) in document.Paths.SelectMany(x => x.Value.Operations ?? [])
            .GroupBy(x => x.Value.OperationId).Where(x => x.Count() > 1).SelectMany(x => x).ToList())
        {
            operation.OperationId = operation.OperationId!.Replace("_", "_" + method.Method[..1] + method.Method[1..].ToLowerInvariant());
        }

        // Tags in the order of the modules, and the modules as groups (x-tagGroups, read by Scalar and Redoc).
        var groups = context.DescriptionGroups.SelectMany(x => x.Items)
            .Select(x => x.ActionDescriptor).OfType<ControllerActionDescriptor>()
            .GroupBy(ModuleName, TagName)
            .OrderBy(x => x.Key, StringComparer.Ordinal)
            .Select(x => (Name: x.Key, Tags: x.Distinct().Order(StringComparer.Ordinal).ToList()))
            .ToList();
        document.Tags = new HashSet<OpenApiTag>(groups.SelectMany(x => x.Tags).Distinct().Select(x => new OpenApiTag { Name = x }));
        document.Extensions ??= new Dictionary<string, IOpenApiExtension>();
        document.Extensions["x-tagGroups"] = new JsonNodeExtension(new JsonArray([.. groups.Select(x => (JsonNode)new JsonObject
        {
            ["name"] = x.Name,
            ["tags"] = new JsonArray([.. x.Tags.Select(t => (JsonNode)t)])
        })]));
    }

    private static IEnumerable<(string Path, OpenApiOperation Operation)> Operations(OpenApiDocument document) =>
        document.Paths.SelectMany(path => (path.Value.Operations ?? []).Select(x => (path.Key, x.Value)));

    private static OpenApiSchema ProblemSchema() => new()
    {
        Type = JsonSchemaType.Object,
        Description = "Error answer (RFC 9457 problem details).",
        Properties = new Dictionary<string, IOpenApiSchema>
        {
            ["type"] = new OpenApiSchema { Type = JsonSchemaType.String },
            ["title"] = new OpenApiSchema { Type = JsonSchemaType.String, Description = "Message for the user, in the language of the request." },
            ["status"] = new OpenApiSchema { Type = JsonSchemaType.Integer },
            ["code"] = new OpenApiSchema { Type = JsonSchemaType.String, Description = "Stable code of a business rule failure, to switch on." },
            ["errors"] = new OpenApiSchema
            {
                Type = JsonSchemaType.Object,
                Description = "Validation messages by field (400).",
                AdditionalProperties = new OpenApiSchema { Type = JsonSchemaType.Array, Items = new OpenApiSchema { Type = JsonSchemaType.String } }
            }
        }
    };

    private static OpenApiSchema MessageSchema() => new()
    {
        Type = JsonSchemaType.Object,
        Description = "Error answer. A form that does not validate answers its messages by field instead.",
        Properties = new Dictionary<string, IOpenApiSchema>
        {
            ["error"] = new OpenApiSchema { Type = JsonSchemaType.String, Description = "Message for the user." },
            ["code"] = new OpenApiSchema { Type = JsonSchemaType.String, Description = "Stable code, on the few errors clients switch on." }
        }
    };

    /// <summary>"CartRuleUsageApiController" = "Cart Rule Usage".</summary>
    private static string TagName(ControllerActionDescriptor action) =>
        WordStart().Replace(ControllerSuffix().Replace(action.ControllerTypeInfo.Name, ""), " $1");

    /// <summary>"VibeCommerce.Module.PaymentStripe.BackOfficeApi" = "PaymentStripe".</summary>
    private static string ModuleName(ControllerActionDescriptor action) =>
        action.ControllerTypeInfo.Assembly.GetName().Name!.Split('.') is [_, _, var module, ..] ? module : "Other";

    [GeneratedRegex("(Api)?(Controller|Contorller)$")]
    private static partial Regex ControllerSuffix();

    [GeneratedRegex("(?<=[a-z])([A-Z])")]
    private static partial Regex WordStart();

    [GeneratedRegex(@"\s+")]
    private static partial Regex Whitespace();

    [GeneratedRegex(@"(?<=^.{15,})( \(|[:;] )")]
    private static partial Regex Details();

    /// <summary>End of a sentence outside brackets; a colon or semicolon counts once the title is long enough.</summary>
    [GeneratedRegex(@"(?<!\be\.g|\bi\.e)\. (?![^(]*\))|(?<=^.{30,})[:;] (?![^(]*\))")]
    private static partial Regex SentenceEnd();

    [GeneratedRegex(@"\{(\w+)")]
    private static partial Regex PathParameter();
}

/// <summary>
/// Puts every controller of an API host in its OpenAPI document: MVC leaves out controllers without <c>[ApiController]</c>,
/// which most back office controllers are.
/// </summary>
public sealed class DescribeAllControllers : IApplicationModelConvention
{
    public void Apply(ApplicationModel application)
    {
        foreach (var controller in application.Controllers)
        {
            controller.ApiExplorer.IsVisible ??= true;
        }
    }
}
