/*
  Admin UI language. Vietnamese strings in the code are the keys; src/locales/{en,ja,ko}.json translate them.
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

const DICTIONARIES: Record<Exclude<AdminLanguage, "vi">, () => Promise<{ default: Dictionary }>> = {
  en: () => import("@/locales/en.json"),
  ja: () => import("@/locales/ja.json"),
  ko: () => import("@/locales/ko.json"),
}

async function loadDictionary(): Promise<Dictionary> {
  if (language === "vi") return {}
  try {
    return (await DICTIONARIES[language]()).default
  } catch {
    // The file could not be downloaded: a Vietnamese admin is better than a blank page.
    return {}
  }
}

const dictionary = await loadDictionary()

/** Translates a Vietnamese UI string; `{0}`, `{1}`… are replaced by `args`. Unknown keys fall back to Vietnamese. */
export function t(text: string, args?: readonly unknown[]): string {
  const template = dictionary[text] || text
  return args?.length ? template.replace(/\{(\d+)\}/g, (match, i: string) => (Number(i) < args.length ? String(args[Number(i)] ?? "") : match)) : template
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
document.title = t("Quản trị VibeCommerce")
