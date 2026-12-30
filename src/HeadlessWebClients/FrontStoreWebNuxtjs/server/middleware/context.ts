import type { H3EventContext } from "h3";
import { CULTURE_HEADER } from "#shared/utils/i18n";
import { cultureOfSegment, localePath, prefixOf } from "#shared/utils/locale";

/** Build output, resized images and the files Vite serves in development. */
const ASSETS = /^\/(_img|_nuxt|_fonts|__(?!nuxt_error)|@|node_modules\/)/;

/** Addresses without a language that nobody signs in for. */
const PLAIN = /^\/(api\/revalidate|sitemap\.xml|robots\.txt)$/;

/** Pages of one shopper, which need a sign-in. */
const MEMBERS_ONLY = /^\/(account|checkout|wishlist)(\/|$)/i;

/**
 * Before anything else: who the request is from, and which language and currency it is in. "/ao-thun" and "/en/ao-thun"
 * are the same page in two languages; the page itself is rendered at "/ao-thun" (server/plugins/pages.ts).
 */
export default defineEventHandler(async (event) => {
  // A page calling this site's own API while it is rendered: the very same context, so the page knows what it was made of.
  // (Nitro hands the caller's context over on the request; nothing from outside can set it.)
  const ofPage = (event.node.req as { __unenv__?: Partial<H3EventContext> }).__unenv__?.vibe;
  if (ofPage) {
    event.context.vibe = ofPage;
    return;
  }
  // "//host/…" would be another site.
  const { pathname, search, searchParams } = new URL(event.path.replace(/^[\\/]+/, "/"), "http://localhost");
  if (ASSETS.test(pathname)) return;

  event.context.vibe = { session: { access: getCookie(event, COOKIE.access), guest: getCookie(event, COOKIE.guest) }, used: nothingUsed() };
  const { vibe } = event.context;
  if (PLAIN.test(pathname)) return;

  const isError = pathname === "/__nuxt_error";
  const isPage = !isError && !/^\/(api|go)\//.test(pathname);
  if (isPage && /\.\w{2,5}$/.test(pathname)) throw createError({ statusCode: 404, message: "Not found" });

  if (!isError) {
    await refreshSession(event);
    if (isPage && event.method === "GET") await countAffiliateVisit(event, searchParams);
    await trackAffiliate(event, isPage && event.method === "GET" ? searchParams : new URLSearchParams());
    // Those calls are no part of the page.
    vibe.used = nothingUsed();
  }

  let store;
  try {
    store = await getStoreInfo(event);
  } catch {
    if (isError) return;
    setResponseHeader(event, "Retry-After", 10);
    throw createError({ statusCode: 503, message: "The store is not available right now." });
  }

  if (!isPage) {
    // The error page is told the address that failed, the API gets the language in a header.
    const wanted = isError ? cultureOfSegment(searchParams.get("url")?.split("/")[1] ?? "", store) : getRequestHeader(event, CULTURE_HEADER);
    const culture = store.cultures.find((c) => c.id === wanted)?.id ?? store.defaultCulture;
    vibe.locale = pageLocale(store, culture, getCookie(event, COOKIE.currency));
    return;
  }

  const segment = pathname.split("/")[1] ?? "";
  const named = cultureOfSegment(segment, store);
  const culture = named ?? store.defaultCulture;
  const prefix = prefixOf(culture, store);
  const path = (named ? pathname.slice(segment.length + 1) : pathname).replace(/\/{2,}/g, "/").replace(/\/$/, "") || "/";
  // One address per page: "/vi-VN/…", "/vi/…" when Vietnamese is the default language, "/cart/" and "//cart" move to the usual one.
  const usual = localePath(prefix, path);
  if (pathname !== usual) return sendRedirect(event, usual + search, 301);

  if (MEMBERS_ONLY.test(path) && !vibe.session.access) {
    return sendRedirect(event, localePath(prefix, `/login?returnUrl=${encodeURIComponent(path + search)}`), 307);
  }

  vibe.locale = pageLocale(store, culture, getCookie(event, COOKIE.currency));
  vibe.page = { path, search };
});
