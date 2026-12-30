// Filters of a product listing, kept in the address (?sort=&page=&categories=&brands=&minPrice=&maxPrice=).

export const SORTS = ["price-asc", "price-desc", "name", "newest"];

/** Query parameters that change what a page shows; any other (utm_source, fbclid…) leaves it as it is. */
export const PAGE_PARAMS = ["page", "sort", "categories", "brands", "minPrice", "maxPrice"];

export type QueryValues = Record<string, unknown>;

/** The first value of a query parameter, "" when there is none. */
export function queryText(query: QueryValues, key: string): string {
  const value = query[key];
  const one = Array.isArray(value) ? value[0] : value;
  return typeof one === "string" ? one : "";
}

/** ?page=, at least 1. */
export function queryPage(query: QueryValues): number {
  return Math.max(1, Math.floor(Number(queryText(query, "page"))) || 1);
}

export function readListingParams(query: QueryValues) {
  const num = (key: string) => {
    const v = Number(queryText(query, key));
    return Number.isFinite(v) && v > 0 ? v : undefined;
  };
  const sort = queryText(query, "sort");
  return {
    sort: SORTS.includes(sort) ? sort : undefined,
    page: queryPage(query),
    categories: queryText(query, "categories") || undefined,
    brands: queryText(query, "brands") || undefined,
    minPrice: num("minPrice"),
    maxPrice: num("maxPrice"),
  };
}
