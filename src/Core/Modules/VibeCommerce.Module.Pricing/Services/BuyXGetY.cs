using System;
using System.Collections.Generic;
using System.Linq;
using VibeCommerce.Module.Pricing.Models;

namespace VibeCommerce.Module.Pricing.Services;

/// <summary>
/// "Buy X get Y" on the units of a cart. A unit is either bought or given away, never both and never in two promotions, so
/// "buy 2 get 1" of the same product needs 3 in the cart. Like in most shops the dearest units count as bought and the
/// cheapest ones are given away. The shopper puts the gift in the cart; a last, incomplete gift counts for what is there.
/// </summary>
public static class BuyXGetY
{
    /// <summary>Units of one line still free for promotions; whether they count as bought and may be given away.</summary>
    public readonly record struct Units(decimal UnitPrice, int Quantity, bool Buys, bool Gets);

    /// <summary>Per line: units used (bought or given away) and the discount on those given away.</summary>
    public sealed record Allocation(int[] Used, decimal[] Discounts)
    {
        public decimal Total => Discounts.Sum();
    }

    public static Allocation Allocate(CartRule rule, IReadOnlyList<Units> lines)
    {
        var result = new Allocation(new int[lines.Count], new decimal[lines.Count]);
        var (buy, get) = (rule.BuyQuantity, rule.GetQuantity);
        if (buy <= 0 || get <= 0)
        {
            return result;
        }

        // A free product is not worth giving away.
        var gets = lines.Select(x => x.Gets && x.UnitPrice > 0).ToArray();
        long Count(Func<int, bool> which) => Enumerable.Range(0, lines.Count).Where(which).Sum(i => (long)lines[i].Quantity);
        var onlyBuy = Count(i => lines[i].Buys && !gets[i]);
        var onlyGet = Count(i => !lines[i].Buys && gets[i]);
        var both = Count(i => lines[i].Buys && gets[i]);

        // Units of lines that could be either, needed as bought ones when the promotion applies n times.
        long Shared(long n) => Math.Max(n * buy - onlyBuy, 0);
        bool Fits(long n) => Shared(n) <= both && onlyGet + both - Shared(n) > (n - 1) * get;
        long low = 0, high = Math.Min((onlyBuy + both) / buy, rule.MaxUsesPerOrder ?? long.MaxValue);
        while (low < high)
        {
            var middle = (low + high + 1) / 2;
            (low, high) = Fits(middle) ? (middle, high) : (low, middle - 1);
        }

        if (low == 0)
        {
            return result;
        }

        var shared = Shared(low);
        var given = Math.Min(low * get, onlyGet + both - shared);
        void Take(IEnumerable<int> order, long units, bool give)
        {
            foreach (var i in order)
            {
                var taken = (int)Math.Min(lines[i].Quantity - result.Used[i], units);
                result.Used[i] += taken;
                units -= taken;
                if (give)
                {
                    var price = lines[i].UnitPrice;
                    result.Discounts[i] = taken * (rule.UsePercentage ? price * rule.DiscountPercentage / 100 : Math.Min(rule.DiscountAmount, price));
                }
            }
        }

        var dearestFirst = Enumerable.Range(0, lines.Count).OrderByDescending(i => lines[i].UnitPrice).ToList();
        Take(dearestFirst.Where(i => lines[i].Buys && !gets[i]), low * buy - shared, give: false);
        Take(dearestFirst.Where(i => lines[i].Buys && gets[i]), shared, give: false);
        Take(dearestFirst.AsEnumerable().Reverse().Where(i => gets[i]), given, give: true);

        if (rule.UsePercentage && rule.MaxDiscountAmount is { } max && result.Total > max)
        {
            var share = max / result.Total;
            for (var i = 0; i < result.Discounts.Length; i++)
            {
                result.Discounts[i] *= share;
            }
        }

        return result;
    }
}
