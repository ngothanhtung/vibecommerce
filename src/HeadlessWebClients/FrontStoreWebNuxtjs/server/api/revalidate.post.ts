import { createHash, timingSafeEqual } from "node:crypto";

const sha256 = (value: string) => createHash("sha256").update(value).digest();

/**
 * FrontStoreApi posts here what changed in the store, `{ tags: ["products", "product:12"] }` (FrontStoreApi:StorefrontUrl),
 * and proves itself with the shared STOREFRONT_KEY. Pages that show it are rendered again on their next visit.
 */
export default defineEventHandler(async (event) => {
  // Without a key anybody could empty the cache: only fine on a development machine.
  if (STOREFRONT_KEY ? !timingSafeEqual(sha256(STOREFRONT_KEY), sha256(getRequestHeader(event, "x-storefront-key") ?? "")) : !import.meta.dev) {
    throw createError({ statusCode: 403, message: "Wrong or missing X-Storefront-Key" });
  }
  const body = await readBody<{ tags?: unknown } | null>(event).catch(() => null);
  if (!Array.isArray(body?.tags)) throw createError({ statusCode: 400, message: "tags is required" });

  const tags = body.tags.filter((tag): tag is string => typeof tag === "string" && /^[a-z]+(:\d+)?$/.test(tag));
  markChanged(tags);
  return { revalidated: tags.length };
});
