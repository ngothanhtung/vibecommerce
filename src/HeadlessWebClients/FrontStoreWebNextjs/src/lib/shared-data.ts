import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { ApiError, readResponse, withQuery, type Query } from "./api-error";
import { tagsOf } from "./cache-tags";
import { STORE_API_BASE } from "./session-cookies";
import { sharedHeaders } from "./storefront-server";
import type { Problem, StoreInfo } from "./types";

type Answer = { ok: true; data: unknown } | { ok: false; problem: Problem };

/**
 * One public answer of the Store API, the same for every visitor and part of the static pages. It is kept until the
 * store changes it (cache-tags.ts) or the time in next.config.ts is up. "Not found" is an answer too; other failures
 * throw, so they are never kept and a page that was rendered before stays.
 */
async function answer(url: string): Promise<Answer> {
  "use cache";
  cacheLife("storefront");
  const res = await fetch(STORE_API_BASE + url, { headers: { Accept: "application/json", ...sharedHeaders } });
  const path = url.split("?")[0];
  if (res.status === 404) {
    cacheTag(...tagsOf(path, null));
    return { ok: false, problem: { status: 404, title: "Not found" } };
  }
  const data = await readResponse<unknown>(res);
  cacheTag(...tagsOf(path, data));
  return { ok: true, data };
}

/** Public data without a language or currency of its own; pages use `publicGet` (public-data.ts). */
export async function sharedGet<T>(path: string, query: Query = {}): Promise<T> {
  const result = await answer(withQuery(path, query));
  if (!result.ok) throw new ApiError(result.problem.status ?? 404, result.problem);
  return result.data as T;
}

/** Store settings: languages, currencies, theme, time zone. */
export async function getStoreInfo(): Promise<StoreInfo> {
  const store = await sharedGet<StoreInfo>("/store");
  // An API from before currencies (deployed or restarted after this site) lists none: only the store's own is shown.
  return { ...store, currencies: store.currencies ?? [] };
}
