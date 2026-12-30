import type { SitemapEntry } from "#shared/types/store";
import { localePath, prefixOf } from "#shared/utils/locale";

/** The most addresses a sitemap may hold. */
const MAX_ADDRESSES = 50_000;

const escapeXml = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Every public page in every language, each naming its other languages. */
export default defineEventHandler(async (event) => {
  setResponseHeader(event, "Content-Type", "application/xml; charset=utf-8");
  const urls: string[] = [];
  if (SITE_URL) {
    const [store, entries] = await Promise.all([getStoreInfo(event), sharedGet<SitemapEntry[]>(event, "/sitemap")]);
    const pages: { path: string; updatedOn: string | null }[] = [
      { path: "/", updatedOn: null },
      { path: "/news", updatedOn: null },
      ...entries.map((e) => ({ path: `/${encodeURIComponent(e.slug)}`, updatedOn: e.updatedOn })),
    ];
    const prefixes = store.cultures.map((c) => ({ culture: c.id, prefix: prefixOf(c.id, store) }));
    for (const { path, updatedOn } of pages.slice(0, Math.floor(MAX_ADDRESSES / prefixes.length))) {
      const addresses = prefixes.map(({ culture, prefix }) => ({ culture, url: escapeXml(SITE_URL + localePath(prefix, path)) }));
      const others =
        prefixes.length > 1
          ? [...addresses, { culture: "x-default", url: escapeXml(SITE_URL + path) }].map((a) => `<xhtml:link rel="alternate" hreflang="${a.culture}" href="${a.url}"/>`).join("")
          : "";
      const modified = updatedOn ? `<lastmod>${escapeXml(updatedOn)}</lastmod>` : "";
      for (const { url } of addresses) urls.push(`<url><loc>${url}</loc>${others}${modified}</url>`);
    }
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join("\n")}\n</urlset>\n`;
});
