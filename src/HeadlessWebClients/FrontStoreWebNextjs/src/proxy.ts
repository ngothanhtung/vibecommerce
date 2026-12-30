import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { cultureOfSegment, localePath, prefixOf } from "@/lib/locale";
import { AFFILIATE_MAX_AGE, COOKIE, LOCALE_HEADER, STORE_API_BASE, cookieOptions, tokenCookies } from "@/lib/session-cookies";
import { sharedHeaders, shopperHeaders } from "@/lib/storefront-server";
import type { StoreInfo, TokenResponse } from "@/lib/types";

/** Renew the access token this long before it expires. */
const REFRESH_MARGIN_MS = 60_000;

/** Cookies for the browser, put on whatever response the request ends with. */
type OutgoingCookies = { name: string; value: string; maxAge: number }[];

const expired = (name: string) => ({ name, value: "", maxAge: 0 });

export async function proxy(request: NextRequest, event: NextFetchEvent) {
  const cookies: OutgoingCookies = [];
  await refreshSession(request, cookies);
  await countAffiliateVisit(request, cookies);
  await trackAffiliate(request, cookies);

  const response = await route(request, event);
  for (const c of cookies) response.cookies.set(c.name, c.value, cookieOptions(c.maxAge));
  return response;
}

/** Route Handlers and metadata files, which have no language. */
const NOT_A_PAGE = /^\/(api|go)\/|^\/(sitemap\.xml|robots\.txt)$/;

/** Pages of one shopper, which need a sign-in. */
const MEMBERS_ONLY = /^\/(account|checkout|wishlist)(\/|$)/;

/**
 * Maps an address to its page: "/ao-thun" and "/en/ao-thun" to app/[lang]/[currency]/[slug] as "/vi-VN/VND/ao-thun" and
 * "/en-US/VND/ao-thun". Language and currency are part of the page's own path, so each pair is a static page and no page
 * reads a cookie to know them.
 */
async function route(request: NextRequest, event: NextFetchEvent): Promise<NextResponse> {
  const { pathname, search } = request.nextUrl;
  const headers = new Headers(request.headers);
  for (const name of Object.values(LOCALE_HEADER)) headers.delete(name);
  if (NOT_A_PAGE.test(pathname)) return NextResponse.next({ request: { headers } });

  const store = await getStore(event);
  if (!store) return new NextResponse("The store is not available right now.", { status: 503, headers: { "Retry-After": "10" } });

  const segment = pathname.split("/")[1];
  const named = cultureOfSegment(segment, store);
  const culture = named ?? store.defaultCulture;
  const prefix = prefixOf(culture, store);
  const path = named ? pathname.slice(segment.length + 1) || "/" : pathname;
  // One address per page: "/vi-VN/…", or "/vi/…" when Vietnamese is the default language, move to the usual one.
  if (named && `/${segment}` !== prefix) return redirectTo(request, localePath(prefix, path) + search, 301);

  if (MEMBERS_ONLY.test(path) && request.method === "GET" && !request.cookies.get(COOKIE.access)?.value) {
    return redirectTo(request, localePath(prefix, `/login?returnUrl=${encodeURIComponent(path + search)}`), 307);
  }

  const offered = (code: string | null | undefined) => store.currencies?.find((c) => c.code === code)?.code;
  const currency = offered(request.cookies.get(COOKIE.currency)?.value) ?? offered(store.cultures.find((c) => c.id === culture)?.currency) ?? store.currency.code;
  headers.set(LOCALE_HEADER.culture, culture);
  headers.set(LOCALE_HEADER.prefix, prefix);
  if (currency !== store.currency.code) headers.set(LOCALE_HEADER.currency, currency);

  const url = request.nextUrl.clone();
  url.pathname = `/${culture}/${currency}${path === "/" ? "" : path}`;
  return NextResponse.rewrite(url, { request: { headers } });
}

function redirectTo(request: NextRequest, path: string, status: 301 | 307) {
  // "//host/…" would be another site.
  return NextResponse.redirect(new URL(path.replace(/^[\\/]+/, "/"), request.url), status);
}

/** Languages and currencies of the store, checked again in the background after this long. */
const STORE_MAX_AGE_MS = 10_000;
let known: { store: StoreInfo; at: number } | null = null;
let loading: Promise<void> | null = null;

async function getStore(event: NextFetchEvent): Promise<StoreInfo | null> {
  if (!known || Date.now() - known.at > STORE_MAX_AGE_MS) {
    loading ??= loadStore().finally(() => (loading = null));
    // The first request waits; later ones go on with what is known, also while the API is down.
    if (known) event.waitUntil(loading);
    else await loading;
  }
  return known?.store ?? null;
}

async function loadStore() {
  try {
    const res = await fetch(`${STORE_API_BASE}/store`, { headers: { Accept: "application/json", ...sharedHeaders }, cache: "no-store" });
    if (res.ok) known = { store: (await res.json()) as StoreInfo, at: Date.now() };
  } catch {
    // Tried again on the next request.
  }
}

/**
 * Keeps the customer signed in: when the access token is missing or about to expire and a refresh token is
 * there, gets a new pair from auth/refresh before the page renders, writing it both to the request (so Server
 * Components see it now) and to the response (so the browser keeps it).
 */
async function refreshSession(request: NextRequest, outgoing: OutgoingCookies) {
  const refreshToken = request.cookies.get(COOKIE.refresh)?.value;
  if (!refreshToken) return;

  const expires = Number(request.cookies.get(COOKIE.expires)?.value ?? 0);
  const hasAccess = Boolean(request.cookies.get(COOKIE.access)?.value);
  if (hasAccess && expires - Date.now() > REFRESH_MARGIN_MS) return;

  let tokens: TokenResponse | null = null;
  try {
    const res = await fetch(`${STORE_API_BASE}/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", ...shopperHeaders(request.headers) },
      body: JSON.stringify({ refreshToken }),
      cache: "no-store",
    });
    if (res.ok) {
      tokens = (await res.json()) as TokenResponse;
    } else if (res.status !== 401) {
      // API trouble: keep the cookies and try again on the next request.
      return;
    }
  } catch {
    return;
  }

  if (!tokens) {
    // The refresh token was refused (expired, password changed): sign out.
    for (const name of [COOKIE.access, COOKIE.refresh, COOKIE.expires]) {
      request.cookies.delete(name);
      outgoing.push(expired(name));
    }
    return;
  }

  for (const c of tokenCookies(tokens)) {
    request.cookies.set(c.name, c.value);
    outgoing.push(c);
  }
}

type AffiliateLink = { affiliateId?: number; affiliate?: string; followedOn?: string };

/** ?affiliateid=12 or ?affiliate=name (parameter names in any case), as the storefront reads them. */
function readAffiliateLink(params: URLSearchParams): AffiliateLink | null {
  for (const [key, value] of params) {
    const name = key.toLowerCase();
    if (name === "affiliateid" && /^\d+$/.test(value) && Number(value) > 0) return { affiliateId: Number(value) };
    if (name === "affiliate" && value.trim()) return { affiliate: value.trim().slice(0, 200) };
  }
  return null;
}

const formatAffiliate = (link: AffiliateLink) => (link.affiliateId ? `id:${link.affiliateId}` : `name:${link.affiliate}`);

/** "id:12@1733450000000": the link and when it was followed (older cookies have no time). */
function parseAffiliate(value: string | undefined): AffiliateLink | null {
  if (!value) return null;
  const at = value.lastIndexOf("@");
  const time = at > 0 ? Number(value.slice(at + 1)) : NaN;
  const raw = at > 0 && Number.isFinite(time) ? value.slice(0, at) : value;
  const followedOn = Number.isFinite(time) ? new Date(time).toISOString() : undefined;
  if (raw.startsWith("id:") && /^\d+$/.test(raw.slice(3))) return { affiliateId: Number(raw.slice(3)), followedOn };
  if (raw.startsWith("name:") && raw.length > 5) return { affiliate: raw.slice(5), followedOn };
  return null;
}

/** A page view (not a prefetch, a Server Action or a data request), where an affiliate link counts as a visit. */
const isPageView = (request: NextRequest) =>
  request.method === "GET" && !request.headers.has("next-router-prefetch") && request.headers.get("purpose") !== "prefetch" && !request.headers.has("rsc");

/**
 * Counts a visit through an affiliate link (POST affiliates/clicks, once a day per visitor and affiliate) with the
 * referring site or utm_source, for the affiliate's traffic sources. Needs no shopper.
 */
async function countAffiliateVisit(request: NextRequest, outgoing: OutgoingCookies) {
  const link = isPageView(request) ? readAffiliateLink(request.nextUrl.searchParams) : null;
  if (!link) return;
  const today = new Date().toISOString().slice(0, 10).replaceAll("-", "");
  const mark = `${formatAffiliate(link)}@${today}`;
  if (request.cookies.get(COOKIE.affiliateClick)?.value === mark) return;

  // A link followed inside this site is not a traffic source.
  let referrer = request.headers.get("referer") ?? "";
  try {
    if (referrer && new URL(referrer).host === request.nextUrl.host) referrer = "";
  } catch {
    referrer = "";
  }
  const utmSource = [...request.nextUrl.searchParams].find(([key]) => key.toLowerCase() === "utm_source")?.[1];
  try {
    const res = await fetch(`${STORE_API_BASE}/affiliates/clicks`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", ...shopperHeaders(request.headers) },
      body: JSON.stringify({ ...link, referrer, utmSource }),
      cache: "no-store",
    });
    if (res.ok || res.status === 422) outgoing.push({ name: COOKIE.affiliateClick, value: mark, maxAge: 24 * 60 * 60 });
  } catch {
    // Not counted; the page still renders.
  }
}

/**
 * Affiliate links (nopCommerce-style): a page opened with ?affiliateid= / ?affiliate= makes the affiliate the
 * shopper's referrer through POST affiliates/track. Without a shopper yet (no session, no guest), the link waits in
 * a cookie and is sent on the first request that has one, so no guest is created just for following a link.
 */
async function trackAffiliate(request: NextRequest, outgoing: OutgoingCookies) {
  const fromUrl = request.method === "GET" ? readAffiliateLink(request.nextUrl.searchParams) : null;
  const stored = request.cookies.get(COOKIE.affiliate)?.value;
  const link = fromUrl ?? parseAffiliate(stored);
  if (!link) {
    if (stored) outgoing.push(expired(COOKIE.affiliate));
    return;
  }

  if (fromUrl) link.followedOn = new Date().toISOString();
  const keep = () => {
    if (fromUrl) outgoing.push({ name: COOKIE.affiliate, value: `${formatAffiliate(fromUrl)}@${Date.now()}`, maxAge: AFFILIATE_MAX_AGE });
  };
  // refreshSession wrote a renewed access token into the request cookies.
  const access = request.cookies.get(COOKIE.access)?.value;
  const guest = request.cookies.get(COOKIE.guest)?.value;
  if (!access && !guest) return keep();

  try {
    const headers: Record<string, string> = { "Content-Type": "application/json", Accept: "application/json", ...shopperHeaders(request.headers) };
    if (access) headers.Authorization = `Bearer ${access}`;
    else if (guest) headers["X-Guest-Token"] = guest;
    const res = await fetch(`${STORE_API_BASE}/affiliates/track`, { method: "POST", headers, body: JSON.stringify(link), cache: "no-store" });
    // Done, or an unknown / inactive affiliate: nothing left to send. Other failures retry on a later request.
    const done = res.ok || (res.status === 422 && ((await res.json().catch(() => null)) as { code?: string } | null)?.code === "affiliate-not-found");
    if (!done) return keep();
    if (stored) outgoing.push(expired(COOKIE.affiliate));
  } catch {
    return keep();
  }
}

export const config = {
  // Pages and Server Actions; not static files or image optimization.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
