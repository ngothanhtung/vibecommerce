import type { H3Event } from "h3";

// Affiliate links (nopCommerce-style): a page opened with ?affiliateid= / ?affiliate= is counted as a visit and makes the
// affiliate the shopper's referrer.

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

/** "id:12@1733450000000": the link and when it was followed. */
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

const isPrefetch = (event: H3Event) => /prefetch/.test(`${getRequestHeader(event, "purpose") ?? ""} ${getRequestHeader(event, "sec-purpose") ?? ""}`);

/**
 * Counts a visit (POST affiliates/clicks, once a day per visitor and affiliate) with the referring site or utm_source,
 * for the affiliate's traffic sources. Needs no shopper.
 */
export async function countAffiliateVisit(event: H3Event, params: URLSearchParams) {
  const link = isPrefetch(event) ? null : readAffiliateLink(params);
  if (!link) return;
  const mark = `${formatAffiliate(link)}@${new Date().toISOString().slice(0, 10).replaceAll("-", "")}`;
  if (getCookie(event, COOKIE.affiliateClick) === mark) return;

  // A link followed inside this site is not a traffic source.
  let referrer = getRequestHeader(event, "referer") ?? "";
  try {
    if (referrer && new URL(referrer).host === getRequestHost(event, { xForwardedHost: true })) referrer = "";
  } catch {
    referrer = "";
  }
  const utmSource = [...params].find(([key]) => key.toLowerCase() === "utm_source")?.[1];
  try {
    const res = await callStore(event, "/affiliates/clicks", { method: "POST", body: { ...link, referrer, utmSource }, anonymous: true });
    if (res.ok || res.status === 422) writeCookie(event, COOKIE.affiliateClick, mark, 24 * 60 * 60);
  } catch {
    // Not counted; the page still renders.
  }
}

/**
 * Tells the API who sent the shopper (POST affiliates/track). Without a shopper yet (no session, no guest) the link waits
 * in a cookie for the first request that has one, so no guest is created just for following a link.
 */
export async function trackAffiliate(event: H3Event, params: URLSearchParams) {
  const fromUrl = readAffiliateLink(params);
  const stored = getCookie(event, COOKIE.affiliate);
  const link = fromUrl ?? parseAffiliate(stored);
  if (!link) {
    if (stored) removeCookie(event, COOKIE.affiliate);
    return;
  }

  if (fromUrl) link.followedOn = new Date().toISOString();
  const keep = () => {
    if (fromUrl) writeCookie(event, COOKIE.affiliate, `${formatAffiliate(fromUrl)}@${Date.now()}`, AFFILIATE_MAX_AGE);
  };
  const { access, guest } = event.context.vibe.session;
  if (!access && !guest) return keep();

  try {
    const res = await callStore(event, "/affiliates/track", { method: "POST", body: link });
    // Done, or an unknown / inactive affiliate: nothing left to send. Other failures retry on a later request.
    const done = res.ok || (res.status === 422 && (await problemOf(res)).code === "affiliate-not-found");
    if (!done) return keep();
    if (stored) removeCookie(event, COOKIE.affiliate);
  } catch {
    return keep();
  }
}
