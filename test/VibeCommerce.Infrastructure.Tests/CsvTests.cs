using System;
using System.Linq;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Infrastructure.Helpers;
using Xunit;

namespace VibeCommerce.Infrastructure.Tests;

public class CsvTests
{
    [Fact]
    public void Quotes_delimiters_and_line_breaks_survive_a_round_trip()
    {
        string[][] rows = [["a", "b"], ["say \"hi\"", "1,5; 2"], ["line 1\r\nline 2", ""], ["", "end"]];
        foreach (var delimiter in new[] { ',', ';', '\t' })
        {
            var text = Csv.Write(rows, delimiter);
            Assert.Equal(rows, Csv.Parse(text, delimiter).Select(x => x.Cells.ToArray()));
        }
    }

    [Theory]
    [InlineData("a,b\r\n1,2\r\n")]
    [InlineData("a,b\n1,2")]
    [InlineData("a,b\r1,2\r")]
    [InlineData("a,b\n\n,\n1,2\n\n")]
    public void Every_line_ending_works_and_empty_lines_are_left_out(string text)
    {
        var rows = Csv.Parse(text, ',');
        Assert.Equal(2, rows.Count);
        Assert.Equal(["1", "2"], rows[1].Cells);
    }

    [Fact]
    public void Lines_are_those_of_the_file() =>
        Assert.Equal([1, 2, 5], Csv.Parse("h\n\"a\nb\"\n\nc\n", ',').Select(x => x.Line));

    [Fact]
    public void An_open_quote_is_an_error() => Assert.Throws<FormatException>(() => Csv.Parse("a\n\"b", ','));

    [Theory]
    [InlineData("a,b,c", ',')]
    [InlineData("a;b;c\n1,5;2,5;3,5,6,7", ';')]
    [InlineData("\"a,x,y\";b\n", ';')]
    [InlineData("a\tb", '\t')]
    [InlineData("a", ',')]
    public void The_delimiter_is_read_from_the_header(string text, char expected) => Assert.Equal(expected, Csv.DetectDelimiter(text));

    [Theory]
    [InlineData("=1+1")]
    [InlineData("+84909")]
    [InlineData("-5%")]
    [InlineData("@cmd")]
    [InlineData("plain")]
    [InlineData("'quoted'")]
    [InlineData("")]
    public void Formulas_are_disarmed_and_come_back_as_typed(string text)
    {
        var cell = Csv.Safe(text);
        Assert.DoesNotContain(cell.Take(1), x => "=+-@".Contains(x));
        Assert.Equal(text, Csv.Plain(cell));
    }

    [Theory]
    [InlineData("0909 123 456", "909123456")]
    [InlineData("+84 909-123-456", "909123456")]
    [InlineData("84909123456", "909123456")]
    [InlineData("(028) 3822.1234", "2838221234")]
    [InlineData("123456", "123456")]
    [InlineData("123", null)]
    [InlineData("SKU-0909", null)]
    [InlineData("", null)]
    public void A_phone_number_is_searched_however_it_is_written(string term, string expected) => Assert.Equal(expected, TextSearch.PhoneDigits(term));
}
