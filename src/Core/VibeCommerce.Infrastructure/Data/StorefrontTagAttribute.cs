using System;

namespace VibeCommerce.Infrastructure.Data;

/// <summary>
/// What a headless storefront caches from this entity. Saving, adding or deleting one sends the tag on
/// <see cref="StorefrontChanges.Channel"/>, and the storefront renders the pages that carry it again
/// (tags of a page: <c>src/lib/cache-tags.ts</c> of FrontStoreWebNextjs, <c>server/utils/cache-tags.ts</c> of FrontStoreWebNuxtjs).
/// </summary>
[AttributeUsage(AttributeTargets.Class, AllowMultiple = true)]
public sealed class StorefrontTagAttribute(string tag) : Attribute
{
    public string Tag { get; } = tag;

    /// <summary>Property whose value makes the tag belong to one record: "product" with the key Id gives "product:12".</summary>
    public string Key { get; set; }

    /// <summary>Changes of only these properties don't count, e.g. the stock of a product for product lists, which don't show it.</summary>
    public string[] Except { get; set; } = [];

    /// <summary>Only edits and deletions count: a new record shows nowhere until another one points to it.</summary>
    public bool SkipAdded { get; set; }
}

public static class StorefrontChanges
{
    /// <summary>PostgreSQL NOTIFY channel; the payload is a comma-separated list of tags.</summary>
    public const string Channel = "vibe_storefront";

    /// <summary>Tag of everything a storefront caches (settings, languages, translations, a sample data load).</summary>
    public const string All = "all";
}
