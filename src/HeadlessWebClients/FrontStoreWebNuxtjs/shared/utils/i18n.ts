// UI strings: Vietnamese text is the key (t("Giỏ hàng")), other languages map it in app/locales/<lang>.ts.
// Content (products, categories, pages…) comes already translated by FrontStoreApi.
import type { Currency } from "./format";

export type Lang = "vi" | "en";
export type Translate = (key: string, ...args: (string | number)[]) => string;

/** Language, address prefix ("" or "/en") and currency of a page, worked out by server/middleware/context.ts. */
export type PageLocale = { culture: string; prefix: string; currency: Currency };

/** Says which language a call of the browser to this site's own API wants; pages are told by their address. */
export const CULTURE_HEADER = "x-vibe-culture";

/** UI language for a store culture: Vietnamese for vi-*, English for everything else. */
export function langOf(culture: string): Lang {
  return culture.toLowerCase().startsWith("vi") ? "vi" : "en";
}

/** `dictionary`: the translations, or null for Vietnamese itself. */
export function translator(dictionary: Record<string, string> | null): Translate {
  return (key, ...args) => {
    const text = dictionary?.[key] ?? key;
    return args.length ? text.replace(/\{(\d+)\}/g, (m, i) => String(args[Number(i)] ?? m)) : text;
  };
}
