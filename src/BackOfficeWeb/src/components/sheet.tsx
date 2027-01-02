import { Redo2Icon, Undo2Icon } from "lucide-react"
import { useState, type ClipboardEvent, type KeyboardEvent, type ReactNode } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Field } from "@/components/common"
import { NumberInput } from "@/components/number-input"
import { InputGroup, InputGroupAddon } from "@/components/ui/input-group"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { t } from "@/lib/i18n"
import { readAmount, separatorsOf } from "@/lib/number-text"
import { useSession } from "@/lib/session"
import { cn } from "cn"

/*
  Editing many prices like in a spreadsheet, inside a normal table: paste a block copied from Excel or Google Sheets
  starting at any cell, undo and redo, move with the arrow keys and Enter, copy the cell above with Ctrl+D. The sheet
  keeps the changed cells by row id, so they survive going to another page of the table. Nothing is saved by itself.
*/

type SheetColumn = {
  key: string
  /** An empty cell is a value of its own (no compare-at price). Otherwise emptying a cell puts the old value back. */
  clearable?: boolean
}

type Edits = ReadonlyMap<string, number | null>

const keyOf = (row: number, column: string) => `${row}:${column}`

export function useSheet({ rows, columns, initial }: { rows: number[]; columns: SheetColumn[]; initial: (row: number, column: string) => number | null }) {
  const { currencyCulture, currencyDecimalPlace } = useSession()
  const [state, setState] = useState<{ edits: Edits; past: Edits[]; future: Edits[]; typing: string | null }>({ edits: new Map(), past: [], future: [], typing: null })

  const value = (row: number, column: string) => (state.edits.has(keyOf(row, column)) ? state.edits.get(keyOf(row, column))! : initial(row, column))

  const clearable = (column: string) => !!columns.find((c) => c.key === column)?.clearable

  /** One step for undo. Typing on in the same cell (`typing`) stays the same step. */
  const change = (cells: { row: number; column: string; value: number | null }[], typing: string | null = null) =>
    setState((s) => {
      const edits = new Map(s.edits)
      for (const cell of cells) {
        const key = keyOf(cell.row, cell.column)
        const back = cell.value === initial(cell.row, cell.column) || (cell.value === null && !typing && !clearable(cell.column))
        if (back) edits.delete(key)
        else edits.set(key, cell.value)
      }
      if (typing && typing === s.typing) return { ...s, edits, future: [] }
      return { edits, past: [...s.past, s.edits].slice(-100), future: [], typing }
    })

  /** A cell that may not stay empty gets its old value back when it is left empty. */
  const settle = (row: number, column: string) => {
    if (clearable(column) || state.edits.get(keyOf(row, column)) !== null) return
    setState((s) => {
      const edits = new Map(s.edits)
      edits.delete(keyOf(row, column))
      return { ...s, edits, typing: null }
    })
  }

  const undo = () => setState((s) => (s.past.length ? { edits: s.past.at(-1)!, past: s.past.slice(0, -1), future: [s.edits, ...s.future], typing: null } : s))
  const redo = () => setState((s) => (s.future.length ? { edits: s.future[0], past: [...s.past, s.edits], future: s.future.slice(1), typing: null } : s))
  const reset = () => setState({ edits: new Map(), past: [], future: [], typing: null })

  const focus = (from: HTMLElement, row: number | undefined, column: string | undefined) => {
    if (row === undefined || column === undefined) return
    const input = from.closest("table")?.querySelector<HTMLInputElement>(`[data-cell="${keyOf(row, column)}"]`)
    input?.focus()
    input?.select()
  }

  const paste = (event: ClipboardEvent<HTMLInputElement>, row: number, column: string) => {
    const lines = event.clipboardData.getData("text/plain").replace(/\r?\n$/, "").split(/\r?\n/).map((line) => line.split("\t"))
    event.preventDefault()
    const sep = separatorsOf(currencyCulture)
    const top = rows.indexOf(row)
    const left = columns.findIndex((c) => c.key === column)
    const cells: { row: number; column: string; value: number | null }[] = []
    let unread = 0
    let outside = 0
    lines.forEach((line, y) =>
      line.forEach((text, x) => {
        const target = rows[top + y]
        const to = columns[left + x]
        if (target === undefined || to === undefined) {
          if (text.trim()) outside++
          return
        }
        const amount = readAmount(text, sep, currencyDecimalPlace)
        if (amount === undefined) unread++
        else if (amount !== null || to.clearable) cells.push({ row: target, column: to.key, value: amount })
      })
    )
    if (cells.length) change(cells)
    const notes = [
      unread ? t("{0} cells could not be read as a number and were left alone.", [unread]) : null,
      outside ? t("{0} cells fell outside the table shown and were skipped.", [outside]) : null,
    ].filter(Boolean)
    if (notes.length) toast.warning(t("Pasted {0} cells", [cells.length]), { description: notes.join(" ") })
    else if (cells.length > 1) toast.success(t("Pasted {0} cells", [cells.length]))
  }

  const keyDown = (event: KeyboardEvent<HTMLInputElement>, row: number, column: string) => {
    const input = event.currentTarget
    const y = rows.indexOf(row)
    const x = columns.findIndex((c) => c.key === column)
    const command = event.ctrlKey || event.metaKey
    const key = event.key.toLowerCase()
    if (command && (key === "z" || key === "y")) {
      event.preventDefault()
      if (key === "y" || event.shiftKey) redo()
      else undo()
    } else if (command && key === "d") {
      event.preventDefault()
      if (y > 0) change([{ row, column, value: value(rows[y - 1], column) }])
    } else if (command || event.altKey) {
      return
    } else if (event.key === "ArrowDown" || (event.key === "Enter" && !event.shiftKey)) {
      event.preventDefault()
      focus(input, rows[y + 1], column)
    } else if (event.key === "ArrowUp" || event.key === "Enter") {
      event.preventDefault()
      focus(input, rows[y - 1], column)
    } else if (event.key === "ArrowLeft" && x > 0 && input.selectionStart === 0) {
      event.preventDefault()
      focus(input, row, columns[x - 1].key)
    } else if (event.key === "ArrowRight" && x < columns.length - 1 && input.selectionEnd === input.value.length) {
      event.preventDefault()
      focus(input, row, columns[x + 1].key)
    }
  }

  /** Props of the NumberInput of a cell. */
  const cell = (row: number, column: string) => ({
    money: true,
    "data-cell": keyOf(row, column),
    value: value(row, column),
    className: cn("text-right tabular-nums", state.edits.has(keyOf(row, column)) && "border-ring bg-accent"),
    onValueChange: (next: number | null) => change([{ row, column, value: next }], keyOf(row, column)),
    onBlur: () => settle(row, column),
    onPaste: (event: ClipboardEvent<HTMLInputElement>) => paste(event, row, column),
    onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => keyDown(event, row, column),
  })

  return { value, change, cell, undo, redo, reset, canUndo: state.past.length > 0, canRedo: state.future.length > 0, edits: state.edits }
}

export type Sheet = ReturnType<typeof useSheet>

/** The changed rows: row id → the changed columns. */
export function changedRows(sheet: Sheet) {
  const rows = new Map<number, Record<string, number | null>>()
  for (const [key, value] of sheet.edits) {
    const [row, column] = key.split(":")
    rows.set(Number(row), { ...rows.get(Number(row)), [column]: value })
  }
  return rows
}

export function SheetToolbar({ sheet, children }: { sheet: Sheet; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {children}
      <Button type="button" variant="outline" size="icon" aria-label={t("Undo")} title={`${t("Undo")} (Ctrl+Z)`} disabled={!sheet.canUndo} onClick={sheet.undo}>
        <Undo2Icon />
      </Button>
      <Button type="button" variant="outline" size="icon" aria-label={t("Redo")} title={`${t("Redo")} (Ctrl+Shift+Z)`} disabled={!sheet.canRedo} onClick={sheet.redo}>
        <Redo2Icon />
      </Button>
    </div>
  )
}

/** One line on how the sheet is used, under the table. */
export function SheetHint() {
  return (
    <p className="text-sm text-muted-foreground">
      {t("Paste a block of cells copied from Excel or Google Sheets. Enter, ↑ ↓: move between rows; Ctrl+D: copy the cell above; Ctrl+Z: undo.")}
    </p>
  )
}

/** Button with a small form: changes prices by a percentage, rounded. `onApply` gets the function that works a price out. */
export function PercentButton({ label, description, initialPercent, onApply }: { label: string; description: string; initialPercent: number; onApply: (reprice: (price: number) => number) => void }) {
  const { currencyDecimalPlace } = useSession()
  const [open, setOpen] = useState(false)
  const [percent, setPercent] = useState<number | null>(initialPercent)
  const [step, setStep] = useState<number | null>(currencyDecimalPlace ? 0.01 : 1000)
  const valid = percent !== null && percent !== 0 && percent > -100
  const apply = () => {
    if (!valid) return
    const smallest = 10 ** -currencyDecimalPlace
    const unit = Math.max(step ?? 0, smallest)
    onApply((price) => {
      const rounded = Math.round((price * (1 + percent / 100)) / unit) * unit
      // A rounding step larger than the price must not make it free.
      return Number(Math.max(rounded, smallest).toFixed(currencyDecimalPlace))
    })
    setOpen(false)
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button type="button" variant="outline" />}>{label}</PopoverTrigger>
      <PopoverContent align="end" className="grid w-80 gap-4">
        <p className="text-sm text-muted-foreground">{description}</p>
        <Field label={t("Percentage")} htmlFor="sheet-percent" hint={t("Negative to lower, positive to raise.")}>
          <InputGroup>
            <NumberInput inGroup allowNegative id="sheet-percent" value={percent} onValueChange={setPercent} />
            <InputGroupAddon align="inline-end">%</InputGroupAddon>
          </InputGroup>
        </Field>
        <Field label={t("Round to")} htmlFor="sheet-step">
          <NumberInput money id="sheet-step" value={step} onValueChange={setStep} />
        </Field>
        <Button type="button" disabled={!valid} onClick={apply}>
          {t("Apply")}
        </Button>
      </PopoverContent>
    </Popover>
  )
}
