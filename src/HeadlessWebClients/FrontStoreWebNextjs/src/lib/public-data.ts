import "server-only";

import { currency as currencyParam, lang as langParam } from "next/root-params";
import { ApiError, type Query } from "./api-error";
import type { Currency } from "./format";
import { prefixOf } from "./locale";
import { getStoreInfo, sharedGet } from "./shared-data";

// For Server Components below app/[lang]/[currency] only: Server Actions and Route Handlers have no root params.

/** The language of the page. */
export async function getCulture(): Promise<string> {
  const [chosen, store] = await Promise.all([langParam(), getStoreInfo()]);
  return store.cultures.some((c) => c.id === chosen) ? (chosen as string) : store.defaultCulture;
}

/** The language prefix of the page's address ("" or "/en"). */
export async function getPrefix(): Promise<string> {
  const [culture, store] = await Promise.all([getCulture(), getStoreInfo()]);
  return prefixOf(culture, store);
}

/** The currency the page shows prices in (picked by the proxy: the shopper's, else their language's, else the store's). */
export async function getCurrency(): Promise<Currency> {
  const [chosen, store, culture] = await Promise.all([currencyParam(), getStoreInfo(), getCulture()]);
  const shown = store.currencies.find((c) => c.code === chosen);
  return shown && shown.code !== store.currency.code
    ? { culture: shown.culture, code: shown.code, decimals: shown.decimalPlaces, rate: shown.rate, roundTo: shown.roundTo, symbol: shown.symbol, isStore: false }
    : { culture: store.currency.culture || culture, code: store.currency.code, decimals: store.currency.decimalPlaces, rate: 1, roundTo: 0, symbol: null, isStore: true };
}

/** Public catalog/CMS data in the language and currency of the page, cached for all visitors. */
export async function publicGet<T>(path: string, query: Query = {}): Promise<T> {
  const [culture, currency] = await Promise.all([getCulture(), getCurrency()]);
  return sharedGet<T>(path, { ...query, culture, currency: currency.isStore ? undefined : currency.code });
}

/** Like {@link publicGet} but resolves to null on 404. */
export async function publicFind<T>(path: string, query: Query = {}): Promise<T | null> {
  try {
    return await publicGet<T>(path, query);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}
