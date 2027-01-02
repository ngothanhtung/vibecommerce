/**
 * What the shopper's pages read and change, passed to the Store API with the shopper's token. Signing in, placing an
 * order and the affiliate page have routes of their own: they need more than a pass-through, or answer with tokens.
 */
const ID = "[\\w-]+";
const ALLOWED: [methods: string, path: string][] = [
  ["GET", "cart"],
  ["POST", "cart/(items|coupon)"],
  ["PUT DELETE", "cart/items/\\d+"],
  ["PUT", "cart/items/\\d+/gift-card"],
  ["GET", "wishlist"],
  ["POST", "wishlist/items"],
  ["DELETE", "wishlist/items/\\d+"],
  ["GET PUT", "me"],
  ["GET POST", "me/addresses"],
  ["PUT DELETE", "me/addresses/\\d+"],
  ["POST", "me/addresses/\\d+/default"],
  ["GET", "me/prices"],
  ["GET", "me/reward-points"],
  ["POST PUT", "me/affiliate"],
  ["POST", "me/affiliate/(payouts|short-links)"],
  ["DELETE", "me/affiliate/short-links/\\d+"],
  ["GET", "orders(/\\d+(/(shipments|return))?)?"],
  ["POST", "orders/\\d+/return-requests"],
  ["GET", "return-requests"],
  ["GET", "payment-methods"],
  ["POST", "checkouts"],
  ["GET", `checkouts/${ID}`],
  ["POST", `checkouts/${ID}/(shipping-quote|gift-cards)`],
  ["PUT", `checkouts/${ID}/reward-points`],
  ["DELETE", `checkouts/${ID}/gift-cards/[\\w%-]+`],
  ["POST", `payments/${ID}/confirm`],
];
const RULES = ALLOWED.map(([methods, path]) => ({ methods: methods.split(" "), path: new RegExp(`^/${path}$`) }));

export default defineEventHandler(async (event) => {
  const [path = "", search] = event.path.slice("/api/shop".length).split("?", 2);
  if (/%2e/i.test(path) || !RULES.some((rule) => rule.methods.includes(event.method) && rule.path.test(path))) {
    throw createError({ statusCode: 404, message: "Not found" });
  }
  if (event.method !== "GET") requireSameSite(event);

  setResponseHeader(event, "Cache-Control", "private, no-store");
  const body = event.method === "GET" ? undefined : await readBody<unknown>(event);
  const res = await callStore(event, search ? `${path}?${search}` : path, { method: event.method, body });
  setResponseStatus(event, res.status);
  if (!res.ok) {
    // The token was refused although it had not expired: the next page asks to sign in again.
    if (res.status === 401 && event.context.vibe.session.access) clearTokens(event);
    return problemOf(res);
  }
  const text = await res.text();
  if (!text) return null;
  setResponseHeader(event, "Content-Type", "application/json");
  return text;
});
