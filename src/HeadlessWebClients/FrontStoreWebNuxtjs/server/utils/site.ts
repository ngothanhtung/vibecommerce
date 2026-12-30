import type { H3Event } from "h3";

/** Origin of this site for links given to others (payment gateways, short links): SITE_URL, else the request's host. */
export function siteOrigin(event: H3Event): string {
  if (process.env.SITE_URL) return SITE_URL;
  return getRequestURL(event, { xForwardedHost: true, xForwardedProto: true }).origin;
}

/** Only this site's own pages may change something with the shopper's cookies. Clients that are not browsers have none to abuse. */
export function requireSameSite(event: H3Event) {
  const site = getRequestHeader(event, "sec-fetch-site");
  const origin = getRequestHeader(event, "origin");
  const same = site ? site === "same-origin" : !origin || URL.parse(origin)?.host === getRequestHost(event, { xForwardedHost: true });
  if (!same) throw createError({ statusCode: 403, message: "Cross-site request" });
}
