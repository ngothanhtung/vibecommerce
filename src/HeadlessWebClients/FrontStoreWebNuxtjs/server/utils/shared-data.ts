import type { H3Event } from "h3";
import type { StoreInfo } from "#shared/types/store";
import { prefixOf } from "#shared/utils/locale";
import type { PageLocale } from "#shared/utils/i18n";

/**
 * Public answers of the Store API, the same for every visitor, kept in the memory of this process. An answer is used
 * until the store changes it (cache-tags.ts, POST /api/revalidate) or its time is up. "Not found" is an answer too; other
 * failures are never kept, and what was known before stays in use: pages keep working while the API is down.
 */
type Answer = {
  found: boolean;
  data: unknown;
  tags: string[];
  /** Number of the last change announced before the API was asked. */
  since: number;
  freshUntil: number;
  /** The API failed to give a newer one: ask again after this. */
  retryAt: number;
};

/** What a page was made of (event.context.vibe.used), so the page can be kept as long as its parts. */
export type UsedData = { tags: Set<string>; since: number; freshUntil: number; personal: boolean };
export const nothingUsed = (): UsedData => ({ tags: new Set(), since: Infinity, freshUntil: Infinity, personal: false });

/** The time covers what changes by itself, such as the start of a sale price. Without the key nothing announces changes, so it is shorter. */
const MAX_AGE_MS = (STOREFRONT_KEY ? 300 : 60) * 1000;
const RETRY_AFTER_MS = 2_000;
const TIMEOUT_MS = 15_000;
const MAX_ANSWERS = 3_000;

const answers = new Map<string, Answer>();
const loading = new Map<string, Promise<Answer>>();

// Changes are numbered instead of searching the caches: what was read before the last change of one of its tags is out of date.
let changes = 0;
const lastChange = new Map<string, number>();

/** Everything that carries one of these tags is out of date from now on. */
export function markChanged(tags: string[]) {
  changes++;
  for (const tag of tags) lastChange.set(tag, changes);
}

export function isOutOfDate(tags: Iterable<string>, since: number) {
  for (const tag of tags) if ((lastChange.get(tag) ?? 0) > since) return true;
  return false;
}

async function load(url: string): Promise<Answer> {
  const since = changes;
  const res = await fetch(STORE_API_BASE + url, { headers: { Accept: "application/json", ...sharedHeaders }, signal: AbortSignal.timeout(TIMEOUT_MS) }).catch(storeDown);
  if (!res.ok && res.status !== 404) throw createError({ statusCode: res.status === 429 ? 503 : res.status, data: await problemOf(res) });
  const data: unknown = res.ok ? await res.json() : null;
  const answer = { found: res.ok, data, tags: tagsOf(url.split("?")[0]!, data), since, freshUntil: Date.now() + MAX_AGE_MS, retryAt: 0 };
  answers.delete(url);
  answers.set(url, answer);
  // The oldest first: `answerTo` moves what is asked for to the end.
  for (const old of answers.keys()) {
    if (answers.size <= MAX_ANSWERS) break;
    answers.delete(old);
  }
  return answer;
}

/** One request per address at a time, however many visitors wait for it. */
function reload(url: string): Promise<Answer> {
  let running = loading.get(url);
  if (!running) {
    running = load(url).finally(() => loading.delete(url));
    loading.set(url, running);
  }
  return running;
}

async function answerTo(url: string): Promise<Answer> {
  const known = answers.get(url);
  if (!known) return reload(url);
  answers.delete(url);
  answers.set(url, known);

  const changed = isOutOfDate(known.tags, known.since);
  if ((!changed && Date.now() < known.freshUntil) || Date.now() < known.retryAt) return known;
  const newer = reload(url).catch(() => {
    known.retryAt = Date.now() + RETRY_AFTER_MS;
    return known;
  });
  // After a change nobody sees the old price again; when only the time is up, this visitor does not wait.
  return changed ? newer : known;
}

type Query = Record<string, string | number | boolean | null | undefined>;

/** Public data without a language or currency of its own; null = not found. Pages use `publicFind`. */
export async function sharedFind<T>(event: H3Event, path: string, query: Query = {}): Promise<T | null> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) if (value !== null && value !== undefined && value !== "") params.set(key, String(value));
  const answer = await answerTo(params.size > 0 ? `${path}?${params}` : path);

  const used = event.context.vibe?.used;
  if (used) {
    for (const tag of answer.tags) used.tags.add(tag);
    used.since = Math.min(used.since, answer.since);
    used.freshUntil = Math.min(used.freshUntil, answer.freshUntil);
  }
  return answer.found ? (answer.data as T) : null;
}

export async function sharedGet<T>(event: H3Event, path: string, query: Query = {}): Promise<T> {
  const data = await sharedFind<T>(event, path, query);
  if (data === null) throw createError({ statusCode: 404, message: "Not found" });
  return data;
}

/** Public catalog/CMS data in the language and currency of the page; null = not found. */
export async function publicFind<T>(event: H3Event, path: string, query: Query = {}): Promise<T | null> {
  const locale = event.context.vibe.locale!;
  return sharedFind<T>(event, path, { ...query, culture: locale.culture, currency: locale.currency.isStore ? undefined : locale.currency.code });
}

export async function publicGet<T>(event: H3Event, path: string, query: Query = {}): Promise<T> {
  const data = await publicFind<T>(event, path, query);
  if (data === null) throw createError({ statusCode: 404, message: "Not found" });
  return data;
}

/** Store settings: languages, currencies, theme, time zone. */
export async function getStoreInfo(event: H3Event): Promise<StoreInfo> {
  const store = await sharedGet<StoreInfo>(event, "/store");
  // An API from before currencies (deployed or restarted after this site) lists none: only the store's own is shown.
  return { ...store, currencies: store.currencies ?? [] };
}

/** Prices are shown in the shopper's currency, else the one their language starts with, else the store's. */
export function pageLocale(store: StoreInfo, culture: string, chosenCurrency: string | undefined): PageLocale {
  const offered = (code: string | null | undefined) => store.currencies.find((c) => c.code === code);
  const shown = offered(chosenCurrency) ?? offered(store.cultures.find((c) => c.id === culture)?.currency);
  const own = store.currency;
  return {
    culture,
    prefix: prefixOf(culture, store),
    currency:
      shown && shown.code !== own.code
        ? { culture: shown.culture, code: shown.code, decimals: shown.decimalPlaces, rate: shown.rate, roundTo: shown.roundTo, symbol: shown.symbol, isStore: false }
        : { culture: own.culture || culture, code: own.code, decimals: own.decimalPlaces, rate: 1, roundTo: 0, symbol: null, isStore: true },
  };
}
