import { locale } from "./i18n"
import { useSession } from "./session"

// Store currency follows the Global.CurrencyCulture setting (same as the storefront CurrencyService).
const CURRENCY_BY_CULTURE: Record<string, string> = {
  "vi-VN": "VND",
  "en-US": "USD",
  "en-GB": "GBP",
  "fr-FR": "EUR",
  "de-DE": "EUR",
  "en-AU": "AUD",
  "en-SG": "SGD",
  "th-TH": "THB",
  "ja-JP": "JPY",
  "ko-KR": "KRW",
  "zh-CN": "CNY",
}

/** Currencies offered for the store, as in StoreCurrency.cs: number culture and decimals per code. */
export const CURRENCIES = [
  { code: "VND", culture: "vi-VN", decimals: 0 },
  { code: "USD", culture: "en-US", decimals: 2 },
  { code: "JPY", culture: "ja-JP", decimals: 0 },
  { code: "KRW", culture: "ko-KR", decimals: 0 },
  { code: "EUR", culture: "de-DE", decimals: 2 },
  { code: "GBP", culture: "en-GB", decimals: 2 },
  { code: "AUD", culture: "en-AU", decimals: 2 },
  { code: "SGD", culture: "en-SG", decimals: 2 },
  { code: "THB", culture: "th-TH", decimals: 0 },
  { code: "CNY", culture: "zh-CN", decimals: 2 },
]

/** "USD · US Dollar · $125,000.00" */
export function currencyLabel({ code, culture, decimals }: (typeof CURRENCIES)[number]) {
  return [code, new Intl.DisplayNames(locale, { type: "currency" }).of(code), moneySample({ code, culture }, decimals)].join(" · ")
}

/** An amount as the store shows it: "$125,000.00", "125.000 ₫". */
export function moneySample({ code, culture }: { code: string; culture: string }, decimals: number) {
  const format = new Intl.NumberFormat(culture, { style: "currency", currency: code, minimumFractionDigits: decimals, maximumFractionDigits: decimals })
  return format.format(125000)
}

export function useMoney() {
  const { currencyCulture, currencyDecimalPlace } = useSession()
  const currency = CURRENCY_BY_CULTURE[currencyCulture]
  const formatter = currency
    ? new Intl.NumberFormat(currencyCulture, {
        style: "currency",
        currency,
        minimumFractionDigits: currencyDecimalPlace,
        maximumFractionDigits: currencyDecimalPlace,
      })
    : new Intl.NumberFormat(currencyCulture, { minimumFractionDigits: currencyDecimalPlace, maximumFractionDigits: currencyDecimalPlace })
  return (value: number | null | undefined) => (value === null || value === undefined ? "—" : formatter.format(value))
}

const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" })
const dateOnly = new Intl.DateTimeFormat(locale, { dateStyle: "medium" })

const toDate = (value: string | null | undefined) => {
  const date = value ? new Date(value) : null
  return date && !Number.isNaN(date.getTime()) ? date : null
}

export function formatDateTime(value: string | null | undefined) {
  const date = toDate(value)
  return date ? dateTime.format(date) : "—"
}

export function formatDate(value: string | null | undefined) {
  const date = toDate(value)
  return date ? dateOnly.format(date) : "—"
}

/** Vietnamese-aware slug: "Cà chua bi" -> "ca-chua-bi". */
export function slugify(text: string) {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
}

/** Notes saved before they used the rich text editor are plain text: one paragraph per line, so line breaks survive. */
export function noteHtml(value: string | null | undefined) {
  if (!value) return ""
  if (/<[a-z][\s\S]*>/i.test(value)) return value
  const escape = (line: string) => line.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  return value
    .split(/\r?\n/)
    .map((line) => `<p>${escape(line)}</p>`)
    .join("")
}

const relative = new Intl.RelativeTimeFormat(locale, { numeric: "auto" })
const STEPS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 31536000],
  ["month", 2592000],
  ["week", 604800],
  ["day", 86400],
  ["hour", 3600],
  ["minute", 60],
]

/** "5 phút trước", in the language of the admin. */
export function timeAgo(value: string) {
  const seconds = (new Date(value).getTime() - Date.now()) / 1000
  const step = STEPS.find(([, size]) => Math.abs(seconds) >= size)
  return step ? relative.format(Math.round(seconds / step[1]), step[0]) : relative.format(0, "minute")
}
