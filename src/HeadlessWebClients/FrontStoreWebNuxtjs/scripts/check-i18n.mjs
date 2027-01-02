// Fails when a t("…") key has no Vietnamese entry in app/locales/vi.ts.
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..", "app");
const files = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(ts|vue)$/.test(name)) files.push(p);
  }
};
walk(root);

const keys = new Set();
for (const file of files) {
  const text = readFileSync(file, "utf8");
  // t("…") in scripts and text, t('…') inside attributes of templates.
  for (const m of text.matchAll(/\bt\(\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)')/g)) keys.add((m[1] ?? m[2]).replace(/\\(['"])/g, "$1"));
  if (file.endsWith("statuses.ts")) for (const m of text.matchAll(/label: "([^"]+)"/g)) keys.add(m[1]);
}

const vi = readFileSync(path.join(root, "locales", "vi.ts"), "utf8");
const missing = [...keys].filter((k) => !vi.includes(`"${k}"`) && !new RegExp(`^\\s*${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}:`, "m").test(vi));
if (missing.length) {
  console.error(`Missing Vietnamese strings in app/locales/vi.ts:\n${missing.map((k) => `  ${k}`).join("\n")}`);
  process.exit(1);
}
console.log(`i18n: ${keys.size} keys, all translated.`);
