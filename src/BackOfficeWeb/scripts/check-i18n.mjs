// Fails when a t("…") key used in src/ is missing from src/locales/{vi,ja,ko}.json, when the three files do not
// have the same keys, or when a translation changes the {0} placeholders (--unused lists entries without a literal t("…")).
import { readFileSync, readdirSync, statSync } from "node:fs"
import path from "node:path"

const root = path.resolve(import.meta.dirname, "..", "src")
const read = (language) => JSON.parse(readFileSync(path.join(root, "locales", `${language}.json`), "utf8"))
const dictionaries = { vi: read("vi"), ja: read("ja"), ko: read("ko") }

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name)
    if (statSync(full).isDirectory()) yield* files(full)
    else if (/\.(ts|tsx)$/.test(name) && !name.endsWith(".test.ts")) yield full
  }
}

// t("…") / t('…') with a plain literal; a lookbehind keeps set("…"), get("…") out.
const pattern = /(?<![A-Za-z0-9_$.])t\(\s*(["'])((?:\\.|(?!\1).)*)\1/g
const used = new Map()
for (const file of files(root)) {
  // Comments may quote t("…") as an example: drop block comments and comment-only lines first.
  const text = readFileSync(file, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((line) => !/^\s*(\/\/|\*)/.test(line))
    .join("\n")
  for (const match of text.matchAll(pattern)) {
    const raw = match[2]
    const key = JSON.parse(match[1] === '"' ? `"${raw}"` : `"${raw.replace(/\\'/g, "'").replace(/(^|[^\\])"/g, '$1\\"')}"`)
    if (!used.has(key)) used.set(key, path.relative(root, file))
  }
}

const keys = new Set([...used.keys(), ...Object.values(dictionaries).flatMap(Object.keys)])
const placeholders = (text) => (text.match(/\{\w+\}/g) ?? []).sort().join()
let errors = 0
for (const [language, dictionary] of Object.entries(dictionaries)) {
  for (const key of keys) {
    const text = dictionary[key]
    if (!text) console.error(`${language}: missing ${JSON.stringify(key)}${used.has(key) ? ` (${used.get(key)})` : ""}`)
    else if (placeholders(text) !== placeholders(key)) console.error(`${language}: placeholders differ in ${JSON.stringify(key)}`)
    else continue
    errors++
  }
}

// Labels sent by the server (permission names…) are translated with t(variable), so they are not found above.
const unused = [...keys].filter((key) => !used.has(key))
if (process.argv.includes("--unused")) for (const key of unused) console.warn(`unused: ${JSON.stringify(key)}`)
if (errors) {
  console.error(`${errors} problem(s) in src/locales`)
  process.exit(1)
}
console.log(`i18n ok: ${used.size} strings in ${Object.keys(dictionaries).join(", ")} (${unused.length} more without a literal t("…"))`)
