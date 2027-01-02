import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { Link } from "react-router"
import { toast } from "sonner"
import { api } from "@/lib/api"
import { ErrorState, Field, PageHeader, Section, SelectInput } from "@/components/common"
import { NumberInput } from "@/components/number-input"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { locale, t } from "@/lib/i18n"

type CurrencyRow = {
  code: string
  culture: string
  decimalPlaces: number
  isStore: boolean
  isEnabled: boolean
  /** Units of this currency per unit of the store's. */
  rate: number
  roundTo: number
  isReferenceRate: boolean
  /** Written instead of the usual symbol, which would read as another currency ("$" of Australia). */
  symbol: string | null
}

type CurrencySettings = {
  storeCode: string
  currencies: CurrencyRow[]
  languages: { id: string; name: string; currencyCode: string | null }[]
}

/** Rates are typed as "1 of the stronger currency = x of the other": nobody types 0.00004. */
type EditRow = CurrencyRow & { inverse: boolean; shown: number | null; saved: number }

const RATE_DECIMALS = 6
const round = (value: number) => Number(value.toFixed(RATE_DECIMALS))

function editRow(row: CurrencyRow): EditRow {
  const inverse = row.rate < 1
  const shown = round(inverse ? 1 / row.rate : row.rate)
  return { ...row, inverse, shown, saved: shown }
}

/** The rate to save; an untouched one stays exactly as it was. */
function rateOf(row: EditRow) {
  if (!row.shown || row.shown === row.saved) return row.shown ? row.rate : 0
  return row.inverse ? Number((1 / row.shown).toPrecision(12)) : row.shown
}

const currencyName = (code: string) => new Intl.DisplayNames(locale, { type: "currency" }).of(code) ?? code

const formatIn = (row: CurrencyRow, value: number) =>
  new Intl.NumberFormat(row.culture, { style: "currency", currency: row.code, minimumFractionDigits: row.decimalPlaces, maximumFractionDigits: row.decimalPlaces })
    .formatToParts(value)
    .map((part) => (part.type === "currency" ? (row.symbol ?? part.value) : part.value))
    .join("")

/** Same rule as DisplayCurrency.Convert on the server. */
function sample(row: EditRow, storeAmount: number) {
  const step = row.roundTo || 10 ** -row.decimalPlaces
  return formatIn(row, Math.max(Math.round((storeAmount * rateOf(row)) / step), 1) * step)
}

const roundOptions = (row: CurrencyRow) => {
  const steps = row.decimalPlaces > 0 ? [0.05, 0.1, 0.5, 1] : [10, 50, 100, 500, 1000]
  if (row.roundTo && !steps.includes(row.roundTo)) steps.push(row.roundTo)
  return [{ value: "0", label: t("No extra rounding") }, ...steps.map((s) => ({ value: String(s), label: t("To {0}", [s.toLocaleString(locale)]) }))]
}

function CurrencyForm({ settings }: { settings: CurrencySettings }) {
  const queryClient = useQueryClient()
  const [rows, setRows] = useState(() => settings.currencies.filter((c) => !c.isStore).map(editRow))
  const [languages, setLanguages] = useState(settings.languages)
  const store = settings.currencies.find((c) => c.isStore)!
  const enabled = rows.filter((r) => r.isEnabled)
  // A whole amount whose conversion is easy to judge: $10, 100.000 ₫, ¥1,000.
  const amount = store.decimalPlaces > 0 ? 10 : store.code === "VND" ? 100000 : 1000

  const change = (code: string, next: Partial<EditRow>) => setRows((all) => all.map((r) => (r.code === code ? { ...r, ...next } : r)))
  const toggle = (row: EditRow, isEnabled: boolean) => {
    change(row.code, { isEnabled })
    if (!isEnabled) setLanguages((all) => all.map((l) => (l.currencyCode === row.code ? { ...l, currencyCode: null } : l)))
  }

  const save = useMutation({
    mutationFn: () =>
      api("/api/currencies", {
        method: "PUT",
        json: {
          storeCode: settings.storeCode,
          currencies: rows.map((r) => ({ code: r.code, isEnabled: r.isEnabled, rate: rateOf(r), roundTo: r.roundTo })),
          languages: languages.map((l) => ({ id: l.id, currencyCode: l.currencyCode })),
        },
      }),
    onSuccess: () => {
      toast.success(t("Currencies saved"))
      queryClient.invalidateQueries({ queryKey: ["currencies"] })
    },
  })

  return (
    <>
      <PageHeader
        title={t("Currency")}
        description={t("Shoppers see prices in the currency they pick, at the rates you set. Orders are always charged in the store's currency.")}
        actions={
          <Button disabled={save.isPending || rows.some((r) => !r.shown)} onClick={() => save.mutate()}>
            {save.isPending ? t("Saving…") : t("Save")}
          </Button>
        }
      />
      <div className="grid gap-6">
        {rows.some((r) => r.isReferenceRate) ? (
          <Alert>
            <AlertTitle>{t("The rates below are only a reference")}</AlertTitle>
            <AlertDescription>{t("Enter the real rate before turning a currency on. Rates do not update by themselves.")}</AlertDescription>
          </Alert>
        ) : null}
        <Section title={t("Currencies shoppers can pick")} description={t("The storefront shows a currency picker once there are two or more.")}>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("On")}</TableHead>
                <TableHead>{t("Currency")}</TableHead>
                <TableHead>{t("Exchange rate")}</TableHead>
                <TableHead>{t("Rounding")}</TableHead>
                <TableHead className="text-right">{t("{0} shows as", [formatIn(store, amount)])}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell>
                  <Switch checked disabled aria-label={t("Turn on {0}", [store.code])} />
                </TableCell>
                <TableCell>
                  <span className="flex items-center gap-2">
                    <span className="font-medium">{store.code}</span> {currencyName(store.code)} <Badge variant="outline">{t("Store charges in")}</Badge>
                  </span>
                </TableCell>
                <TableCell colSpan={2}>
                  <Link className="text-muted-foreground hover:underline" to="/settings">
                    {t("Change in Settings")}
                  </Link>
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatIn(store, amount)}</TableCell>
              </TableRow>
              {rows.map((r) => (
                <TableRow key={r.code}>
                  <TableCell>
                    <Switch checked={r.isEnabled} onCheckedChange={(on) => toggle(r, Boolean(on))} aria-label={t("Turn on {0}", [r.code])} />
                  </TableCell>
                  <TableCell>
                    <span className="font-medium">{r.code}</span> {currencyName(r.code)}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <span className="w-16 whitespace-nowrap text-muted-foreground">1 {r.inverse ? r.code : store.code} =</span>
                      <NumberInput
                        className="w-32"
                        aria-label={t("{0} rate", [r.code])}
                        aria-invalid={!r.shown || undefined}
                        value={r.shown}
                        decimals={RATE_DECIMALS}
                        onValueChange={(shown) => change(r.code, { shown })}
                      />
                      <span className="text-muted-foreground">{r.inverse ? store.code : r.code}</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <SelectInput
                      className="w-44"
                      aria-label={t("{0} rounding", [r.code])}
                      value={String(r.roundTo)}
                      onValueChange={(value) => change(r.code, { roundTo: Number(value) })}
                      options={roundOptions(r)}
                    />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{r.shown ? sample(r, amount) : "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Section>
        <Section title={t("Default currency per language")} description={t("Shoppers of a language see prices in this currency until they pick another one.")}>
          {languages.map((l) => (
            <Field key={l.id} label={l.name} htmlFor={`currency-${l.id}`}>
              <SelectInput
                id={`currency-${l.id}`}
                className="w-full max-w-sm"
                value={l.currencyCode ?? store.code}
                onValueChange={(code) => setLanguages((all) => all.map((x) => (x.id === l.id ? { ...x, currencyCode: code === store.code ? null : code } : x)))}
                options={[store, ...enabled].map((c) => ({ value: c.code, label: `${c.code} · ${currencyName(c.code)}` }))}
              />
            </Field>
          ))}
        </Section>
      </div>
    </>
  )
}

export default function CurrenciesPage() {
  const query = useQuery({ queryKey: ["currencies"], queryFn: () => api<CurrencySettings>("/api/currencies") })
  if (query.error) return <ErrorState error={query.error} />
  if (!query.data) return <Skeleton className="h-96 w-full" />
  // Remounted with the saved values after each load.
  return <CurrencyForm key={query.dataUpdatedAt} settings={query.data} />
}
