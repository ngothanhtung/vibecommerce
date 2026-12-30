import type { H3Event } from "h3";
import type { TokenResponse } from "#shared/types/store";

// The browser never sees the tokens: they live in httpOnly cookies and only this server calls FrontStoreApi with them.

export const COOKIE = {
  /** Bearer access token of the signed-in customer. */
  access: "vibe_at",
  /** Refresh token (POST auth/refresh). */
  refresh: "vibe_rt",
  /** Access token expiry, epoch milliseconds. */
  expires: "vibe_exp",
  /** X-Guest-Token of an anonymous shopper (cart before sign-in). */
  guest: "vibe_guest",
  /** Currency prices are shown in (written by the currency switcher). */
  currency: "vibe_currency",
  /** Affiliate link not sent to the API yet ("id:12@1733450000000" or "name:blog-me-bim@…"), waiting for a shopper. */
  affiliate: "vibe_aff",
  /** Affiliate link visit already counted today ("id:12@20261206"), so a visitor counts once a day. */
  affiliateClick: "vibe_aff_click",
} as const;

/** Identity's bearer refresh tokens live 14 days. */
const REFRESH_MAX_AGE = 14 * 24 * 60 * 60;
const GUEST_MAX_AGE = 30 * 24 * 60 * 60;
export const AFFILIATE_MAX_AGE = 30 * 24 * 60 * 60;

/** Who the request is from. Kept beside the cookies: calls of a page to this site's own API carry the old cookies. */
export type Session = { access?: string; guest?: string };

export function writeCookie(event: H3Event, name: string, value: string, maxAge: number) {
  setCookie(event, name, value, { httpOnly: true, sameSite: "lax", secure: !import.meta.dev, path: "/", maxAge });
}

export function removeCookie(event: H3Event, name: string) {
  writeCookie(event, name, "", 0);
}

/** Keeps the tokens of auth/login, auth/register, auth/refresh or me/password. */
export function saveTokens(event: H3Event, tokens: TokenResponse) {
  writeCookie(event, COOKIE.access, tokens.accessToken, tokens.expiresIn);
  writeCookie(event, COOKIE.expires, String(Date.now() + tokens.expiresIn * 1000), tokens.expiresIn);
  writeCookie(event, COOKIE.refresh, tokens.refreshToken, REFRESH_MAX_AGE);
  event.context.vibe.session.access = tokens.accessToken;
}

export function saveGuest(event: H3Event, token: string) {
  writeCookie(event, COOKIE.guest, token, GUEST_MAX_AGE);
  event.context.vibe.session.guest = token;
}

/** After signing in the guest's cart belongs to the account. */
export function forgetGuest(event: H3Event) {
  removeCookie(event, COOKIE.guest);
  event.context.vibe.session.guest = undefined;
}

export function clearTokens(event: H3Event) {
  for (const name of [COOKIE.access, COOKIE.refresh, COOKIE.expires]) removeCookie(event, name);
  event.context.vibe.session.access = undefined;
}

/** Renew the access token this long before it expires. */
const REFRESH_MARGIN_MS = 60_000;

/** Keeps the customer signed in: gets a new pair of tokens before the page renders when the access token is about to expire. */
export async function refreshSession(event: H3Event) {
  const refreshToken = getCookie(event, COOKIE.refresh);
  if (!refreshToken) return;
  const expires = Number(getCookie(event, COOKIE.expires) ?? 0);
  if (event.context.vibe.session.access && expires - Date.now() > REFRESH_MARGIN_MS) return;

  try {
    const res = await callStore(event, "/auth/refresh", { method: "POST", body: { refreshToken }, anonymous: true });
    if (res.ok) saveTokens(event, (await res.json()) as TokenResponse);
    // Refused (expired, password changed): signed out. Other failures: the cookies stay for the next request.
    else if (res.status === 401) clearTokens(event);
  } catch {
    // The API is not reachable: tried again on the next request.
  }
}
