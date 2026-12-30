/** Public lists of the Store API that pages ask for themselves, answered from the shared cache. */
const ALLOWED = [
  /^products$/,
  /^news$/,
  /^news-categories$/,
  /^countries$/,
  /^countries\/[A-Za-z]{2,3}\/states-provinces$/,
  /^states-provinces\/\d+\/districts$/,
  /^shipping\/map$/,
];

const PARAMS = ["category", "brand", "q", "minPrice", "maxPrice", "categories", "brands", "sort", "page", "pageSize", "facets"];

export default defineEventHandler((event) => {
  const path = getRouterParam(event, "path") ?? "";
  if (!ALLOWED.some((pattern) => pattern.test(path))) throw createError({ statusCode: 404, message: "Not found" });
  const query = getQuery(event);
  return publicGet(event, `/${path}`, Object.fromEntries(PARAMS.filter((name) => query[name] !== undefined).map((name) => [name, String(query[name])])));
});
