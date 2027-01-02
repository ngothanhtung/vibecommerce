using System.Text.RegularExpressions;

namespace VibeCommerce.Module.Core.Emails;

/// <summary>Addresses are personal data: screens, API answers and logs only get them masked.</summary>
public static partial class EmailPrivacy
{
    public const string Unknown = "***";

    /// <summary><c>buyer@example.test</c> → <c>b***@example.test</c>.</summary>
    public static string Mask(string email)
    {
        var at = email?.LastIndexOf('@') ?? -1;
        return at < 1 ? Unknown : $"{email[0]}***{email[at..]}";
    }

    /// <summary>Text of a mail server with every address in it masked, cut to <paramref name="max"/> characters.</summary>
    public static string MaskAll(string text, int max = 500)
    {
        if (string.IsNullOrWhiteSpace(text))
        {
            return null;
        }

        // PostgreSQL text cannot hold NUL characters.
        var masked = Address().Replace(text.Replace("\0", ""), x => Mask(x.Value)).ReplaceLineEndings(" ").Trim();
        return masked.Length > max ? masked[..max] : masked;
    }

    [GeneratedRegex(@"[^\s<>""'(),;:=\[\]]+@[^\s<>""'(),;:=\[\]]+", RegexOptions.CultureInvariant)]
    private static partial Regex Address();
}
