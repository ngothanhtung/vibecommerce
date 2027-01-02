/*
  Admin UI language. English strings in the code are the keys; src/locales/{vi,ja,ko}.json translate them.
  English is the default until the browser picks another one. Only the chosen language is downloaded (its own chunk), before the rest of the app is evaluated.
  t() is called at render time and at module load (nav labels, column configs), so changing the language
  saves it and reloads the page instead of re-rendering in place.
*/

export type AdminLanguage = "vi" | "en" | "ja" | "ko"

export const ADMIN_LANGUAGES: { id: AdminLanguage; label: string; locale: string }[] = [
  { id: "en", label: "English", locale: "en-US" },
  { id: "vi", label: "Tiếng Việt", locale: "vi-VN" },
  { id: "ja", label: "日本語", locale: "ja-JP" },
  { id: "ko", label: "한국어", locale: "ko-KR" },
]

const STORAGE_KEY = "vibe-backoffice-lang"

function readLanguage(): AdminLanguage {
  try {
    const saved = ADMIN_LANGUAGES.find((l) => l.id === localStorage.getItem(STORAGE_KEY))
    if (saved) return saved.id
  } catch {
    // storage unavailable (private mode): fall through
  }
  return "en"
}

export const language: AdminLanguage = readLanguage()

/** BCP 47 locale for dates and numbers in the admin. */
export const locale = ADMIN_LANGUAGES.find((l) => l.id === language)!.locale

type Dictionary = Record<string, string>

const DICTIONARIES: Record<Exclude<AdminLanguage, "en">, () => Promise<{ default: Dictionary }>> = {
  vi: () => import("@/locales/vi.json"),
  ja: () => import("@/locales/ja.json"),
  ko: () => import("@/locales/ko.json"),
}

async function loadDictionary(): Promise<Dictionary> {
  if (language === "en") return {}
  try {
    return (await DICTIONARIES[language]()).default
  } catch {
    // The file could not be downloaded: an English admin is better than a blank page.
    return {}
  }
}

const dictionary = await loadDictionary()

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

export function setLanguage(next: AdminLanguage) {
  if (next === language) return
  try {
    localStorage.setItem(STORAGE_KEY, next)
  } catch {
    return
  }
  window.location.reload()
}

document.documentElement.lang = language
document.title = t("VibeCommerce Admin")
