// Languages in the address, like the theme shop: the default language has no prefix ("/ao-thun"), the others start
// with their code ("/en/ao-thun"). server/middleware/context.ts reads it off the address and app/router.options.ts makes
// it the base of the router, so pages, routes and links are written without a language.
import type { StoreInfo } from "../types/store";

type Languages = Pick<StoreInfo, "defaultCulture" | "cultures">;

const code = (culture: string) => culture.split("-")[0]!.toLowerCase();

/** "" for the default language, else "/en" ("/en-gb" when two languages of the store share "en"). */
export function prefixOf(culture: string, { defaultCulture, cultures }: Languages): string {
  if (culture === defaultCulture) return "";
  return `/${cultures.filter((c) => code(c.id) === code(culture)).length > 1 ? culture.toLowerCase() : code(culture)}`;
}

/** The language a first path segment stands for (two-letter or full code, any case). */
export function cultureOfSegment(segment: string, { cultures }: Languages): string | undefined {
  const wanted = segment.toLowerCase();
  const byFullCode = cultures.find((c) => c.id.toLowerCase() === wanted);
  if (byFullCode) return byFullCode.id;
  const byCode = cultures.filter((c) => code(c.id) === wanted);
  return byCode.length === 1 ? byCode[0]!.id : undefined;
}

/** A path of this site ("/cart") in the language of `prefix`. Other addresses, files and paths that have the prefix stay. */
export function localePath(prefix: string, href: string): string {
  if (!prefix || !href.startsWith("/") || href.startsWith("//") || /^\/(user-content|brand|api|go)\//.test(href)) return href;
  if (href.startsWith(prefix) && /^([/?#]|$)/.test(href.slice(prefix.length))) return href;
  return /^\/($|[?#])/.test(href) ? prefix + href.slice(1) : prefix + href;
}

/** Links to pages of this site inside editor HTML, which are written without a language. */
export function localizeHtml(html: string | null | undefined, prefix: string): string {
  if (!html || !prefix) return html ?? "";
  return html.replace(/(<a\s(?:[^>]*?\s)?href=")(\/[^"]*)"/gi, (_, start: string, href: string) => `${start}${localePath(prefix, href)}"`);
}
