import type { H3Event } from "h3";
import type { TokenResponse } from "#shared/types/store";

/** Runs a call of the Store API that answers with tokens and keeps them in the cookies; the browser only learns that it worked. */
export async function signInWith(event: H3Event, path: string, body: unknown): Promise<unknown> {
  requireSameSite(event);
  setResponseHeader(event, "Cache-Control", "private, no-store");
  const res = await callStore(event, path, { method: "POST", body, withGuest: true });
  if (!res.ok) {
    setResponseStatus(event, res.status);
    return problemOf(res);
  }
  saveTokens(event, (await res.json()) as TokenResponse);
  forgetGuest(event);
  return null;
}
