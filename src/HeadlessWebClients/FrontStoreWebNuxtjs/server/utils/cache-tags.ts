// Which changes in the store make a cached answer of the Store API out of date. The tags on the .NET side are the
// [StorefrontTag] attributes of the entities; POST /api/revalidate receives them and expires what carries them.

/** Every cached answer: settings, languages and translations can change any of them. */
export const ALL = "all";

const RULES: [RegExp, string[]][] = [
  [/^\/store$/, []],
  [/^\/slugs\//, ["slugs"]],
  [/^\/products$/, ["products", "prices", "categories", "brands"]],
  [/^\/products\/\d+$/, ["prices", "categories", "brands", "attributes"]],
  [/^\/categories/, ["categories"]],
  [/^\/brands/, ["brands"]],
  [/^\/widgets$/, ["widgets", "products", "prices", "categories"]],
  [/^\/menus/, ["menus", "slugs"]],
  [/^\/(pages|page-categories)/, ["pages"]],
  [/^\/news/, ["news"]],
  [/^\/sitemap$/, ["products", "categories", "brands", "pages", "news"]],
  [/^\/(countries|states-provinces)/, ["locations"]],
];

type WithIds = { id: number }[] | null | undefined;

/** Tags of the answer `data` to GET `path` (without its query). */
export function tagsOf(path: string, data: unknown): string[] {
  const tags = [ALL, ...(RULES.find(([pattern]) => pattern.test(path))?.[1] ?? [])];
  const productId = path.match(/^\/products\/(\d+)$/)?.[1];
  if (productId) {
    // The page also shows its variations and the related products, each a product of its own.
    const product = (data ?? {}) as { variations?: WithIds; relatedProducts?: WithIds; crossSellProducts?: WithIds };
    const shown = [product.variations, product.relatedProducts, product.crossSellProducts].flatMap((list) => list ?? []).map((p) => p.id);
    // Beyond this the entry follows every product.
    tags.push(...new Set([Number(productId), ...shown].map((id) => `product:${id}`)));
    if (tags.length > 120) return [...tags.slice(0, 120), "products"];
  }
  return tags;
}
