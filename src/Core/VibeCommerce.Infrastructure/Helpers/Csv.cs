using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;

namespace VibeCommerce.Infrastructure.Helpers;

/// <summary>CSV text (RFC 4180): quoted cells, line breaks inside them, and cells a spreadsheet would run as formulas.</summary>
public static class Csv
{
    private const string FormulaStarts = "=+-@\t\r";

    public static string Write(IEnumerable<IReadOnlyList<string>> rows, char delimiter = ',')
    {
        var builder = new StringBuilder();
        foreach (var row in rows)
        {
            builder.AppendJoin(delimiter, row.Select(x => Quote(x, delimiter))).Append("\r\n");
        }

        return builder.ToString();
    }

    /// <summary>The cell in quotes when it needs them.</summary>
    public static string Quote(string value, char delimiter = ',') =>
        value == null ? string.Empty
        : value.AsSpan().ContainsAny(['"', '\r', '\n', delimiter]) ? "\"" + value.Replace("\"", "\"\"") + "\""
        : value;

    /// <summary>
    /// Text typed by people (names, notes…) for a file opened in a spreadsheet: a leading apostrophe keeps "=HYPERLINK(…)" from
    /// running as a formula. <see cref="Plain"/> takes it off again.
    /// </summary>
    public static string Safe(string text) => !string.IsNullOrEmpty(text) && FormulaStarts.Contains(text[0]) ? "'" + text : text;

    public static string Plain(string cell) => cell is { Length: > 1 } && cell[0] == '\'' && FormulaStarts.Contains(cell[1]) ? cell[1..] : cell;

    /// <summary>The delimiter of the first line: spreadsheets set to Vietnamese, among others, save with ';'.</summary>
    public static char DetectDelimiter(string text)
    {
        var counts = new Dictionary<char, int> { [','] = 0, [';'] = 0, ['\t'] = 0 };
        var quoted = false;
        foreach (var c in text)
        {
            if (c == '"')
            {
                quoted = !quoted;
            }
            else if (!quoted && c is '\r' or '\n')
            {
                break;
            }
            else if (!quoted && counts.ContainsKey(c))
            {
                counts[c]++;
            }
        }

        return counts.MaxBy(x => x.Value).Key;
    }

    /// <summary>The rows with the line of the file each one starts on (1-based). Empty lines are left out.</summary>
    /// <exception cref="FormatException">A quoted cell is never closed.</exception>
    public static List<(int Line, List<string> Cells)> Parse(string text, char delimiter)
    {
        var rows = new List<(int, List<string>)>();
        var cells = new List<string>();
        var cell = new StringBuilder();
        var quoted = false;
        var line = 1;
        var start = 1;

        void EndRow()
        {
            cells.Add(cell.ToString());
            cell.Clear();
            if (cells.Any(x => !string.IsNullOrWhiteSpace(x)))
            {
                rows.Add((start, cells));
            }

            cells = [];
        }

        for (var i = 0; i < text.Length; i++)
        {
            var c = text[i];
            if (c == '\n' || (c == '\r' && (i + 1 == text.Length || text[i + 1] != '\n')))
            {
                line++;
            }

            if (quoted)
            {
                if (c != '"')
                {
                    cell.Append(c);
                }
                else if (i + 1 < text.Length && text[i + 1] == '"')
                {
                    cell.Append('"');
                    i++;
                }
                else
                {
                    quoted = false;
                }
            }
            else if (c == '"' && cell.Length == 0)
            {
                quoted = true;
            }
            else if (c == delimiter)
            {
                cells.Add(cell.ToString());
                cell.Clear();
            }
            else if (c == '\n')
            {
                EndRow();
                start = line;
            }
            else if (c == '\r')
            {
                if (i + 1 == text.Length || text[i + 1] != '\n')
                {
                    EndRow();
                    start = line;
                }
            }
            else
            {
                cell.Append(c);
            }
        }

        if (quoted)
        {
            throw new FormatException("A quoted cell is not closed.");
        }

        if (cells.Count > 0 || cell.Length > 0)
        {
            EndRow();
        }

        return rows;
    }
}
