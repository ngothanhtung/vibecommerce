using System.Collections.Generic;
using System.Text.RegularExpressions;

namespace VibeCommerce.Module.SampleData.Data;

/// <summary>Puts the sample scripts in another language.</summary>
public static partial class SampleSql
{
    /// <summary>
    /// Replaces every text literal of a statement that <paramref name="translations"/> knows (whole literals only, so
    /// the SQL around them never changes).
    /// </summary>
    public static string Translate(string statement, IReadOnlyDictionary<string, string> translations) =>
        translations.Count == 0
            ? statement
            : Literal().Replace(statement, match =>
                translations.TryGetValue(match.Groups[1].Value.Replace("''", "'"), out var text) ? $"'{text.Replace("'", "''")}'" : match.Value);

    [GeneratedRegex("'((?:[^']|'')*)'")]
    private static partial Regex Literal();
}
