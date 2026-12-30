/** Store-local date (and time) for ISO strings from the API. */
export function formatDate(iso: string, culture: string, timeZone: string, withTime = false) {
  return new Intl.DateTimeFormat(culture, {
    timeZone,
    dateStyle: "medium",
    ...(withTime ? { timeStyle: "short" } : {}),
  }).format(new Date(iso));
}

/** The currency prices are shown in; amounts of the API are in the store's currency, `rate` units of this one each. */
export type Currency = { culture: string; code: string; decimals: number; rate: number; roundTo: number; symbol: string | null; isStore: boolean };

/** An amount of the API in the currency it is shown in, converted like the API does. */
export function shownAmount(storeAmount: number, currency: Currency) {
  const step = currency.roundTo || 10 ** -currency.decimals;
  return currency.isStore || storeAmount <= 0 ? storeAmount : Math.max(Math.round((storeAmount * currency.rate) / step), 1) * step;
}

/** Prices the API returns without a preformatted text (filters, the cart with a coupon). */
export function formatMoney(storeAmount: number, currency: Currency) {
  return new Intl.NumberFormat(currency.culture, {
    style: "currency",
    currency: currency.code,
    minimumFractionDigits: currency.decimals,
    maximumFractionDigits: currency.decimals,
  })
    .formatToParts(shownAmount(storeAmount, currency))
    .map((part) => (part.type === "currency" ? (currency.symbol ?? part.value) : part.value))
    .join("");
}

/** One line of an address for lists and order summaries. */
export function addressLine(a: {
  addressLine1?: string | null;
  addressLine2?: string | null;
  districtName?: string | null;
  city?: string | null;
  stateOrProvinceName?: string | null;
  zipCode?: string | null;
  countryName?: string | null;
}) {
  return [a.addressLine1, a.addressLine2, a.districtName, a.city, a.stateOrProvinceName, a.zipCode, a.countryName]
    .filter(Boolean)
    .join(", ");
}

const ENTITIES: Record<string, string> = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'" };

/**
 * Plain text of sanitised editor HTML (news summaries, page bodies) for card excerpts and meta descriptions:
 * tags dropped (block ends become spaces), entities decoded, whitespace collapsed.
 */
export function htmlToText(html: string | null | undefined) {
  if (!html) return "";
  return html
    .replace(/<\/(p|div|li|h[1-6])>|<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (entity, code: string) => {
      const lower = code.toLowerCase();
      if (lower.startsWith("#x")) return String.fromCodePoint(parseInt(lower.slice(2), 16));
      if (lower.startsWith("#") && lower !== "#39") return String.fromCodePoint(Number(lower.slice(1)));
      return ENTITIES[lower] ?? entity;
    })
    .replace(/\s+/g, " ")
    .trim();
}
