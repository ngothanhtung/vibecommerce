import "server-only";

import type { Metadata } from "next";
import { localePath, prefixOf } from "./locale";
import { getPrefix } from "./public-data";
import { getStoreInfo } from "./shared-data";

/**
 * Public address of this site. Static pages are built without a request, so it cannot come from one: without SITE_URL
 * a production site has no canonical and hreflang links and an empty sitemap.
 */
export const SITE_URL = (process.env.SITE_URL ?? (process.env.NODE_ENV === "production" ? "" : "http://localhost:3000")).replace(/\/+$/, "");

/** Address of `path` in every language of the store, for hreflang links ("x-default" = the default language). */
export async function languageAddresses(path: string): Promise<Record<string, string>> {
  const store = await getStoreInfo();
  return Object.fromEntries([...store.cultures.map((c) => [c.id, SITE_URL + localePath(prefixOf(c.id, store), path)]), ["x-default", SITE_URL + path]]);
}

/** Canonical and hreflang links of the page at `path` (without its language). */
export async function pageAddresses(path: string): Promise<Metadata["alternates"]> {
  if (!SITE_URL) return undefined;
  const [languages, prefix, store] = await Promise.all([languageAddresses(path), getPrefix(), getStoreInfo()]);
  return { canonical: SITE_URL + localePath(prefix, path), languages: store.cultures.length > 1 ? languages : undefined };
}
