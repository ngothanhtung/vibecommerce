/* Reading and writing numbers with the separators of the store currency ("1.234.567,5" for vi-VN). */

export type Separators = { group: string; decimal: string }

const separatorsCache = new Map<string, Separators>()

export function separatorsOf(culture: string): Separators {
  let found = separatorsCache.get(culture)
  if (!found) {
    let parts: Intl.NumberFormatPart[] = []
    try {
      parts = new Intl.NumberFormat(culture).formatToParts(1234567.5)
    } catch {
      parts = new Intl.NumberFormat("en-US").formatToParts(1234567.5)
    }
    found = { group: parts.find((p) => p.type === "group")?.value ?? ",", decimal: parts.find((p) => p.type === "decimal")?.value ?? "." }
    separatorsCache.set(culture, found)
  }
  return found
}

/**
 * An amount pasted from a spreadsheet: null for an empty cell, undefined when it cannot be read for certain. Currency
 * signs and spaces are dropped. Both "1.250.000" and "1,250,000" are understood; where a single separator could mean
 * either ("1.250" in a dollar store) the store's own way of writing decides, and if it does not fit, nothing is guessed.
 */
export function readAmount(raw: string, sep: Separators, decimals: number): number | null | undefined {
  const text = raw.replace(/[\s\u00a0\u202f'’]/g, "").replace(/^[^\d.,()-]+|[^\d.,()-]+$/gu, "")
  if (text === "") return raw.trim() === "" ? null : undefined
  if (!/^\d[\d.,]*$/.test(text)) return undefined

  const marks = [...text].filter((ch) => ch === "." || ch === ",")
  const last = marks.at(-1)
  const both = new Set(marks).size === 2
  // "1.234,5" / "1,234.5": the last one is the decimal separator. Repeated: thousands. Alone: as the store writes it.
  const decimal = both ? last : marks.length === 1 ? (last === sep.decimal ? last : undefined) : undefined
  const [int, fraction = "", ...rest] = decimal ? text.split(decimal) : [text]
  if (rest.length) return undefined

  const group = decimal === "." ? "," : decimal === "," ? "." : last
  const groups = group ? int.split(group) : [int]
  if (groups.length > 1 && (groups[0].length > 3 || groups[0] === "" || groups.slice(1).some((x) => x.length !== 3))) return undefined
  if (!/^\d+$/.test(groups.join("")) || (decimal && !/^\d+$/.test(fraction))) return undefined
  // "1.250" may be a thousand or one and a quarter; prices don't have three decimals.
  if (fraction.length === 3 && !both) return undefined
  if (fraction.replace(/0+$/, "").length > decimals) return undefined
  return Number(`${groups.join("")}.${fraction || "0"}`)
}
