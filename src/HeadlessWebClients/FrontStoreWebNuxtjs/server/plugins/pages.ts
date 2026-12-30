import { PAGE_PARAMS } from "#shared/utils/listing";

/**
 * Pages everybody sees the same (home, product, category, news, CMS page) are rendered once per language and currency and
 * kept as HTML in memory, until the store changes something on them or their data is due again (server/utils/shared-data.ts).
 * What belongs to one shopper is not in them: the browser asks for the number on the cart by itself.
 */
type Page = { body: string; tags: Set<string>; since: number; freshUntil: number };

const MAX_BYTES = 128 * 1024 * 1024;
const pages = new Map<string, Page>();
let bytes = 0;

const PERSONAL = /^\/(account|checkout|wishlist|cart|login|register|forgot-password|reset-password|search)(\/|$)/i;

function forget(key: string) {
  const page = pages.get(key);
  if (!page) return;
  // JavaScript keeps two bytes per character.
  bytes -= page.body.length * 2;
  pages.delete(key);
}

export default defineNitroPlugin((nitro) => {
  nitro.hooks.hook("render:before", (ctx) => {
    const { event } = ctx;
    const vibe = event.context.vibe;
    if (!vibe?.page || !vibe.locale) return;
    const { path, search } = vibe.page;
    const query = new URLSearchParams(search);
    const isShared = !PERSONAL.test(path) && !PAGE_PARAMS.some((name) => query.has(name));

    // The app renders the address without its language. A shared page also leaves out the query, which says nothing about it
    // (utm_source…): the browser reads its own.
    event._path = event.node.req.url = isShared ? path : path + search;
    setResponseHeader(event, "Cache-Control", isShared ? "private, no-cache" : "private, no-store");
    if (!isShared || import.meta.dev) return;

    const key = `${vibe.locale.culture} ${vibe.locale.currency.code} ${path}`;
    const known = pages.get(key);
    if (known && Date.now() < known.freshUntil && !isOutOfDate(known.tags, known.since)) {
      pages.delete(key);
      pages.set(key, known);
      ctx.response = { body: known.body, statusCode: 200, headers: { "content-type": "text/html;charset=utf-8" } };
      return;
    }
    forget(key);
    event.context.pageKey = key;
  });

  nitro.hooks.hook("render:response", (response, { event }) => {
    const key = event.context.pageKey as string | undefined;
    if (!key || response.statusCode !== 200 || typeof response.body !== "string") return;
    const { used } = event.context.vibe;
    if (used.personal || used.tags.size === 0 || Date.now() >= used.freshUntil || isOutOfDate(used.tags, used.since)) return;
    forget(key);
    pages.set(key, { body: response.body, tags: used.tags, since: used.since, freshUntil: used.freshUntil });
    bytes += response.body.length * 2;
    for (const old of pages.keys()) {
      if (bytes <= MAX_BYTES) break;
      forget(old);
    }
  });
});
