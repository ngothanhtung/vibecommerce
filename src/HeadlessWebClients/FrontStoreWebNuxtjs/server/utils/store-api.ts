import type { H3Event } from "h3";
import type { Problem } from "#shared/types/store";

const TIMEOUT_MS = 30_000;

/** Nobody answered at the API's address. */
export function storeDown(): never {
  throw createError({ statusCode: 503, message: "The store is not available right now." });
}

/** For cached data shared by all visitors: the key alone, never the address of one of them. */
export const sharedHeaders: Record<string, string> = STOREFRONT_KEY ? { "X-Storefront-Key": STOREFRONT_KEY } : {};

/**
 * Every shopper's API calls leave from this server's IP, so FrontStoreApi would count them against one rate limit.
 * STOREFRONT_KEY lets it trust the shopper's address sent here.
 */
function shopperHeaders(event: H3Event): Record<string, string> {
  if (!STOREFRONT_KEY) return {};
  // The last address is the one our own reverse proxy saw; earlier ones can be made up by the client.
  const ip = getRequestHeader(event, "x-forwarded-for")?.split(",").at(-1)?.trim();
  return ip ? { ...sharedHeaders, "X-Client-IP": ip } : {};
}

type CallOptions = {
  method?: string;
  body?: unknown;
  /** Without the shopper's token. */
  anonymous?: boolean;
  /** Sends the guest token beside the customer's, so signing in moves the guest's cart to the account. */
  withGuest?: boolean;
};

/** Calls the Store API for one shopper. The answer is never cached, and neither is a page that shows it. */
export async function callStore(event: H3Event, path: string, { method = "GET", body, anonymous, withGuest }: CallOptions = {}): Promise<Response> {
  const { session, locale, used } = event.context.vibe;
  used.personal = true;
  const headers = new Headers({ Accept: "application/json", ...shopperHeaders(event) });
  if (locale) {
    headers.set("Accept-Language", locale.culture);
    if (!locale.currency.isStore) headers.set("X-Currency", locale.currency.code);
  }
  if (!anonymous) {
    if (session.access) headers.set("Authorization", `Bearer ${session.access}`);
    if (session.guest && (!session.access || withGuest)) headers.set("X-Guest-Token", session.guest);
  }
  if (body !== undefined) headers.set("Content-Type", "application/json");

  const res = await fetch(STORE_API_BASE + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch(storeDown);
  if (!anonymous) {
    // The API creates a guest for the first thing somebody puts in the cart.
    const issued = res.headers.get("X-Guest-Token");
    if (issued && issued !== session.guest && !session.access) saveGuest(event, issued);
  }
  return res;
}

/** An answer that is not 2xx, passed on to the browser with its ProblemDetails (business rules carry a stable `code`). */
export async function problemOf(res: Response): Promise<Problem> {
  try {
    return (await res.json()) as Problem;
  } catch {
    return { status: res.status, title: res.statusText };
  }
}

/** Data of one shopper; failures are thrown with the API's status and problem. */
export async function shopperGet<T>(event: H3Event, path: string): Promise<T> {
  const res = await callStore(event, path);
  if (!res.ok) throw createError({ statusCode: res.status, data: await problemOf(res) });
  return (await res.json()) as T;
}
