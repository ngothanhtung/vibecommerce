import type { MetadataRoute } from "next";
import { SITE_URL, languageAddresses } from "@/lib/seo";
import { getStoreInfo, sharedGet } from "@/lib/shared-data";
import type { SitemapEntry } from "@/lib/types";

/** The most addresses a sitemap may hold. */
const MAX_ADDRESSES = 50_000;

/** Every public page in every language, each naming its other languages. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (!SITE_URL) return [];
  const [store, entries] = await Promise.all([getStoreInfo(), sharedGet<SitemapEntry[]>("/sitemap")]);
  const pages = [{ path: "/", updatedOn: null }, { path: "/news", updatedOn: null }, ...entries.map((e) => ({ path: `/${encodeURIComponent(e.slug)}`, updatedOn: e.updatedOn }))];
  const urls = await Promise.all(
    pages.slice(0, Math.floor(MAX_ADDRESSES / store.cultures.length)).map(async ({ path, updatedOn }) => {
      const languages = await languageAddresses(path);
      const shared = { lastModified: updatedOn ?? undefined, alternates: store.cultures.length > 1 ? { languages } : undefined };
      return store.cultures.map((c) => ({ url: languages[c.id], ...shared }));
    }),
  );
  return urls.flat();
}
