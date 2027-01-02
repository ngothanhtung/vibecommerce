import "server-only";

import { cookies, headers as requestHeaders } from "next/headers";
import { redirect } from "next/navigation";
import { ApiError, readResponse } from "./api-error";
import { langOf, translator } from "./i18n";
import { localePath } from "./locale";
import { COOKIE, GUEST_MAX_AGE, LOCALE_HEADER, STORE_API_BASE, cookieOptions } from "./session-cookies";
import { shopperHeaders } from "./storefront-server";
import type { ActionResult } from "./types";

/** Language, address prefix and currency of the page a request came from, as the proxy worked them out. */
export async function requestLocale() {
  const h = await requestHeaders();
  return { culture: h.get(LOCALE_HEADER.culture) ?? "", prefix: h.get(LOCALE_HEADER.prefix) ?? "", currency: h.get(LOCALE_HEADER.currency) };
}

/** redirect() to a path of this site in the shopper's language. */
export async function redirectTo(path: string): Promise<never> {
  redirect(localePath((await requestLocale()).prefix, path));
}

type CallOptions = { method?: string; body?: unknown; guestToken?: boolean; locale?: { culture: string; currency: string | null } };

/**
 * Shopper data and actions: sends the customer's bearer token (or the guest token), never cached. When the
 * API creates a guest it returns X-Guest-Token, which is kept in a cookie (only possible in Server Actions and
 * Route Handlers, where every write happens).
 */
export async function storeApi<T>(path: string, { method = "GET", body, guestToken, locale }: CallOptions = {}): Promise<T> {
  const jar = await cookies();
  const headers = new Headers({ Accept: "application/json", ...shopperHeaders(await requestHeaders()) });
  const { culture, currency } = locale ?? (await requestLocale());
  if (culture) headers.set("Accept-Language", culture);
  if (currency) headers.set("X-Currency", currency);
  const access = jar.get(COOKIE.access)?.value;
  const guest = jar.get(COOKIE.guest)?.value;
  if (access) headers.set("Authorization", `Bearer ${access}`);
  // Signing in sends the guest token too, so the API moves the guest's cart to the account.
  if (guest && (!access || guestToken)) headers.set("X-Guest-Token", guest);
  if (body !== undefined) headers.set("Content-Type", "application/json");

  const res = await fetch(STORE_API_BASE + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });

  const issued = res.headers.get("X-Guest-Token");
  if (issued && issued !== guest && !access) {
    try {
      jar.set(COOKIE.guest, issued, cookieOptions(GUEST_MAX_AGE));
    } catch {
      // Server Components cannot set cookies; reads never create guests anyway.
    }
  }
  return readResponse<T>(res);
}

/** Like {@link storeApi} for reads, resolving to null on 404. */
export async function storeFind<T>(path: string): Promise<T | null> {
  try {
    return await storeApi<T>(path);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

/** Runs a Server Action body and turns API failures into a message the form can show. */
export async function action<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (e) {
    if (e instanceof ApiError) {
      const fields = e.problem.errors;
      const first = fields ? Object.values(fields).flat()[0] : undefined;
      const t = translator(langOf((await requestLocale()).culture));
      const error = e.status === 401 && !e.problem.title ? t("Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.") : first ?? e.message;
      return { ok: false, error, code: e.code ?? (e.status === 401 ? "unauthorized" : undefined), fields };
    }
    // redirect()/notFound() inside the action must keep propagating.
    throw e;
  }
}
