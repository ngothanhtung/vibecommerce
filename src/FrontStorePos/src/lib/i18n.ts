import vi from "@/locales/vi.json"

/*
  POS UI language. English strings in the code are the keys; src/locales/vi.json maps them to Vietnamese
  (same convention as BackOfficeWeb). The language is a setting of this machine: changing it reloads the window.
  `npm run check:i18n` fails when a t("…") key has no Vietnamese entry.
*/

export type PosLanguage = "vi" | "en"

export const POS_LANGUAGES: { id: PosLanguage; label: string; locale: string }[] = [
  { id: "en", label: "English", locale: "en-US" },
  { id: "vi", label: "Tiếng Việt", locale: "vi-VN" },
]

const STORAGE_KEY = "vibe-pos-lang"

function readLanguage(): PosLanguage {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === "vi" || saved === "en") return saved
  } catch {
    // storage unavailable: fall through
  }
  return "en"
}

export const language: PosLanguage = readLanguage()

/** BCP 47 locale for dates and numbers. */
export const locale = POS_LANGUAGES.find((l) => l.id === language)!.locale

const dictionary: Record<string, string> = language === "vi" ? (vi as Record<string, string>) : {}

/** Translates an English UI string; `{0}`, `{1}`… are replaced by `args`. Unknown keys fall back to English. */
export function t(text: string, args?: readonly unknown[]): string {
  const template = dictionary[text] || text
  return args?.length ? template.replace(/\{(\d+)\}/g, (match, i: string) => (Number(i) < args.length ? String(args[Number(i)] ?? "") : match)) : template
}

/** Dictionary entries with {0}, longest fixed text first, so that the most precise one wins. */
let templates: { pattern: RegExp; order: number[]; text: string }[] | undefined

function messageTemplates() {
  templates ??= Object.entries(dictionary)
    .filter(([key]) => /\{\d+\}/.test(key) && key.replace(/\{\d+\}/g, "").replace(/[^A-Za-z]/g, "").length >= 6)
    .sort(([a], [b]) => b.replace(/\{\d+\}/g, "").length - a.replace(/\{\d+\}/g, "").length)
    .map(([key, text]) => ({
      pattern: new RegExp(`^${key.split(/\{\d+\}/).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("([\\s\\S]+?)")}$`),
      order: [...key.matchAll(/\{(\d+)\}/g)].map((match) => Number(match[1])),
      text,
    }))
  return templates
}

/**
 * Translates a message written by the server (English, with its names and numbers already filled in): looked up as it is,
 * then against the entries with placeholders ("Warehouse {0} is inactive."). A text without an entry is shown as it came.
 */
export function translateMessage(message: string): string {
  const exact = dictionary[message]
  if (exact) return exact
  for (const { pattern, order, text } of messageTemplates()) {
    const match = pattern.exec(message)
    if (!match) continue
    // A status or an error inside the message has its own entry.
    const args: string[] = []
    order.forEach((index, i) => (args[index] = translateMessage(match[i + 1])))
    return text.replace(/\{(\d+)\}/g, (placeholder, i: string) => args[Number(i)] ?? placeholder)
  }
  return message
}

export function setLanguage(next: PosLanguage) {
  if (next === language) return
  try {
    localStorage.setItem(STORAGE_KEY, next)
  } catch {
    return
  }
  window.location.reload()
}

if (typeof document !== "undefined") document.documentElement.lang = language
