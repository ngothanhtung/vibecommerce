/**
 * Every shopper's API calls leave from this server's IP, so FrontStoreApi would count them against one rate limit.
 * STOREFRONT_KEY (= FrontStoreApi:StorefrontKey of the API) lets it trust the shopper's address sent here. Server only.
 */
const KEY = process.env.STOREFRONT_KEY;

/** For cached data shared by all visitors. Never add the shopper's IP there: the headers are part of Next's cache key. */
export const sharedHeaders: Record<string, string> = KEY ? { "X-Storefront-Key": KEY } : {};

/** For calls made for one shopper; `incoming` = the headers of the shopper's request. */
export function shopperHeaders(incoming: Headers): Record<string, string> {
  if (!KEY) return {};
  // The last address is the one our own reverse proxy saw; earlier ones can be made up by the client.
  const ip = incoming.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  return ip ? { ...sharedHeaders, "X-Client-IP": ip } : {};
}
