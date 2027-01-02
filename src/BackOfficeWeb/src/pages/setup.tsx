import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowLeftIcon, ArrowRightIcon, CheckIcon, EyeIcon, InfoIcon, StoreIcon, TriangleAlertIcon, XIcon } from "lucide-react"
import { useMemo, useState, type FormEvent, type ReactNode } from "react"
import { Link, Navigate, useNavigate, useSearchParams } from "react-router"
import { toast } from "sonner"
import { ErrorState, EmptyState, Field, Section, SelectInput, SwitchField } from "@/components/common"
import { ConfirmAction } from "@/components/confirm"
import { BrandMark } from "@/components/brand-mark"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList } from "@/components/ui/combobox"
import { FieldContent, FieldDescription, FieldGroup, FieldLabel, FieldTitle, Field as UiField } from "@/components/ui/field"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Skeleton } from "@/components/ui/skeleton"
import { api } from "@/lib/api"
import { CURRENCIES, currencyLabel, moneySample } from "@/lib/format"
import { ADMIN_LANGUAGES, language, locale, setLanguage, t, type AdminLanguage } from "@/lib/i18n"
import { sessionQueryKey, useSession, type Session } from "@/lib/session"
import { ChangePasswordSection } from "@/pages/account-security"
import { EmailSettingsFields, useEmailSettings } from "@/pages/email-settings"
import type { Language } from "@/pages/languages"
import { SAMPLE_LABELS } from "@/pages/sample-data"
import { PAYMENT_CONFIG, type Provider } from "@/pages/system"
import type { Theme } from "@/pages/themes"

/*
  First-run setup wizard (/setup). RequireSession sends administrators here while the new database is marked
  Setup.Pending; "Hệ thống > Chạy lại thiết lập" opens it again later: then every step can be opened directly and the
  wizard can be left at any time. Every step saves through the same API as its
  own admin page and the current step is in the URL, so a reload (changing the admin language does one) keeps it.
*/

type SetupState = {
  pending: boolean
  hasProducts: boolean
  usesDefaultPassword: boolean
  timeZoneId: string
  currencyCode: string | null
  currencyDecimalPlaces: number
}

type CurrencyPick = { code: string; decimals: number }

const DEFAULT_CURRENCY = "USD" // of a new store, like FirstRunSetup.DefaultCurrency

const languageCurrency = (culture: string) => CURRENCIES.find((c) => c.culture.startsWith(`${culture.split("-")[0]}-`))

type StepKey = "language" | "data" | "theme" | "timezone" | "password" | "payments" | "email" | "done"

const STEPS: { key: StepKey; label: string; optional?: boolean }[] = [
  { key: "language", label: t("Language and currency") },
  { key: "data", label: t("Starting data"), optional: true },
  { key: "theme", label: t("Store theme"), optional: true },
  { key: "timezone", label: t("Time zone") },
  { key: "password", label: t("Administrator password"), optional: true },
  { key: "payments", label: t("Payment"), optional: true },
  { key: "email", label: t("Outgoing email"), optional: true },
  { key: "done", label: t("Complete") },
]

type StepProps = { state: SetupState; onNext: () => void; onBack?: () => void }

export default function SetupPage() {
  const session = useSession()
  const [params, setParams] = useSearchParams()
  const [sample, setSample] = useState<string | null>(null)
  const [currency, setCurrency] = useState<CurrencyPick | null>(null) // kept here: going back to its step shows the pick
  const query = useQuery({ queryKey: ["setup"], queryFn: () => api<SetupState>("/api/setup"), enabled: session.isAdmin, gcTime: 0 })
  // A step moves on when its save finishes: no leaving or jumping until then.
  const saving = useIsMutating() > 0

  if (!session.isAdmin) return <Navigate to="/" replace />

  const state = query.data
  const requested = params.get("step")
  // The password step is only for the public default password; it stays while it is the open step.
  const steps = STEPS.filter((s) => s.key !== "password" || state?.usesDefaultPassword || requested === "password")
  const index = Math.max(0, steps.findIndex((s) => s.key === requested))
  const step = steps[index]
  const go = (next: number) => {
    setParams({ step: steps[next].key })
    window.scrollTo({ top: 0 })
  }
  const rerun = state?.pending === false
  const props = state ? { state, onNext: () => go(index + 1), onBack: index > 0 ? () => go(index - 1) : undefined } : null

  return (
    <main className="min-h-svh bg-muted/40">
      <div className="mx-auto grid w-full max-w-5xl gap-6 p-4 md:p-10 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-10">
        <aside className="grid min-w-0 grid-cols-1 content-start gap-6">
          <div className="flex items-center gap-3">
            <BrandMark className="size-10" />
            <div className="min-w-0 leading-tight">
              <h1 className="font-medium">{t("Store setup")}</h1>
              <p className="text-sm text-muted-foreground">{t("Step {0} of {1}: {2}", [index + 1, steps.length, step.label])}</p>
            </div>
          </div>
          <nav aria-label={t("Setup steps")} className="hidden lg:block">
            <ol className="grid gap-1">
              {steps.map((s, i) => (
                <li key={s.key}>
                  <Button
                    variant={i === index ? "secondary" : "ghost"}
                    className="w-full justify-start"
                    aria-current={i === index ? "step" : undefined}
                    disabled={saving || (i > index && !rerun)}
                    onClick={() => go(i)}
                  >
                    <span className="grid size-5 shrink-0 place-items-center text-xs tabular-nums">{i < index ? <CheckIcon aria-hidden /> : i + 1}</span>
                    {s.label}
                  </Button>
                </li>
              ))}
            </ol>
          </nav>
          {rerun ? (
            <Button variant="outline" className="justify-self-start" disabled={saving} nativeButton={false} render={<Link to="/" />}>
              <XIcon aria-hidden /> {t("Exit setup")}
            </Button>
          ) : null}
        </aside>

        <div className="min-w-0">
          {query.error ? <ErrorState error={query.error} /> : null}
          {!props && !query.error ? <Skeleton className="h-80 w-full" /> : null}
          {props && step.key === "language" ? <LanguageStep {...props} pickedCurrency={currency} onPickCurrency={setCurrency} /> : null}
          {props && step.key === "data" ? <DataStep {...props} pickedCurrency={currency} onLoaded={setSample} /> : null}
          {props && step.key === "theme" ? <ThemeStep {...props} sample={sample} /> : null}
          {props && step.key === "timezone" ? <TimeZoneStep {...props} /> : null}
          {props && step.key === "password" ? <PasswordStep {...props} /> : null}
          {props && step.key === "payments" ? <PaymentsStep {...props} /> : null}
          {props && step.key === "email" ? <EmailStep {...props} /> : null}
          {props && step.key === "done" ? <DoneStep {...props} /> : null}
        </div>
      </div>
    </main>
  )
}

/** Back on the left; skip (optional steps only) and the step's own button on the right. */
function StepFooter({ onBack, onSkip, disabled, children }: { onBack?: () => void; onSkip?: () => void; disabled?: boolean; children?: ReactNode }) {
  return (
    <div className="mt-6 flex flex-wrap items-center gap-2">
      {onBack ? (
        <Button type="button" variant="ghost" disabled={disabled} onClick={onBack}>
          <ArrowLeftIcon aria-hidden /> {t("Back")}
        </Button>
      ) : null}
      <div className="ml-auto flex flex-wrap gap-2">
        {onSkip ? (
          <Button type="button" variant="outline" disabled={disabled} onClick={onSkip}>
            {t("Skip")}
          </Button>
        ) : null}
        {children}
      </div>
    </div>
  )
}

function NextButton({ pending, pendingLabel, disabled }: { pending: boolean; pendingLabel?: string; disabled?: boolean }) {
  return (
    <Button type="submit" disabled={pending || disabled}>
      {pending ? (pendingLabel ?? t("Saving…")) : t("Continue")}
      {pending ? null : <ArrowRightIcon aria-hidden />}
    </Button>
  )
}

function Notice({ warning, children }: { warning?: boolean; children: ReactNode }) {
  return (
    <Alert>
      {warning ? <TriangleAlertIcon /> : <InfoIcon />}
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  )
}

function Choice({ id, value, title, description }: { id: string; value: string; title: string; description?: string }) {
  return (
    <FieldLabel htmlFor={id}>
      <UiField orientation="horizontal">
        <RadioGroupItem value={value} id={id} />
        <FieldContent>
          <FieldTitle>{title}</FieldTitle>
          {description ? <FieldDescription>{description}</FieldDescription> : null}
        </FieldContent>
      </UiField>
    </FieldLabel>
  )
}

/* ---- 1. Languages, currency and its format ---- */

type LanguageStepProps = StepProps & { pickedCurrency: CurrencyPick | null; onPickCurrency: (currency: CurrencyPick) => void }

function LanguageStep({ state, onNext, pickedCurrency, onPickCurrency }: LanguageStepProps) {
  const queryClient = useQueryClient()
  const languages = useQuery({ queryKey: ["languages"], queryFn: () => api<Language[]>("/api/languages") })
  const [picked, setPicked] = useState<string | null>(null)
  const [pickedLanguages, setPickedLanguages] = useState<string[] | null>(null)
  const all = languages.data ?? []
  const current = all.find((l) => l.isDefault)?.id ?? ""
  const isUsed = (l: Language) => pickedLanguages?.includes(l.id) ?? l.isEnabled
  const used = all.filter(isUsed)
  // The default is always one of the languages in use: leaving it out passes the role on to the first one left.
  const value = [picked, current].find((id) => used.some((l) => l.id === id)) ?? used[0]?.id ?? ""
  // Picking another language for a new, empty store brings its currency; otherwise the store keeps its own.
  const suggested = state.pending && !state.hasProducts && value !== current ? languageCurrency(value) : undefined
  const saved = CURRENCIES.some((c) => c.code === state.currencyCode) ? { code: state.currencyCode!, decimals: state.currencyDecimalPlaces } : null
  const pick = pickedCurrency ?? suggested ?? saved ?? CURRENCIES.find((c) => c.code === DEFAULT_CURRENCY)!
  const currency = CURRENCIES.find((c) => c.code === pick.code)
  const save = useMutation({
    mutationFn: async () => {
      // Switched on first and off last: the default language is never off.
      const toggle = (l: Language) => api(`/api/languages/${l.id}`, { method: "PUT", json: { name: l.name, isEnabled: !l.isEnabled } })
      for (const l of used) if (!l.isEnabled) await toggle(l)
      if (value !== current) await api(`/api/languages/${value}/default`, { method: "POST" })
      for (const l of all) if (l.isEnabled && !isUsed(l)) await toggle(l)
      if (currency && (pick.code !== saved?.code || pick.decimals !== saved.decimals))
        await api("/api/setup/currency", { method: "PUT", json: { currencyCode: pick.code, decimalPlaces: pick.decimals } })
    },
    onSuccess: async () => {
      queryClient.invalidateQueries({ queryKey: ["themes"] }) // their pictures are in the store's language
      queryClient.invalidateQueries({ queryKey: ["settings"] })
      queryClient.invalidateQueries({ queryKey: ["cultures"] })
      queryClient.invalidateQueries({ queryKey: sessionQueryKey })
      // The next step shows both.
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["languages"] }), queryClient.invalidateQueries({ queryKey: ["setup"] })])
      onNext()
    },
    onError: () => {
      // Some of it may be saved: the next try starts from what the store has now.
      setPickedLanguages(used.map((l) => l.id))
      queryClient.invalidateQueries({ queryKey: ["languages"] })
    },
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    save.mutate()
  }

  return (
    <form onSubmit={submit} className="grid gap-6">
      <Section title={t("Admin language")} description={t("Applies right away, in this browser only.")}>
        <RadioGroup aria-label={t("Admin language")} className="sm:grid-cols-2" value={language} onValueChange={(next) => setLanguage(next as AdminLanguage)}>
          {ADMIN_LANGUAGES.map((l) => (
            <Choice key={l.id} id={`admin-${l.id}`} value={l.id} title={l.label} />
          ))}
        </RadioGroup>
      </Section>
      <Section title={t("Store language")} description={t("Pick one or more languages shoppers can use. With one, the store and the sample data only have that language. You can switch on more later in System > Languages.")}>
        {languages.error ? <ErrorState error={languages.error} /> : null}
        {languages.isPending ? <Skeleton className="h-32 w-full" /> : null}
        {languages.data ? (
          <FieldGroup role="group" aria-label={t("Store language")} className="grid gap-3 sm:grid-cols-2">
            {all.map((l) => (
              <FieldLabel key={l.id} htmlFor={`store-${l.id}`}>
                <UiField orientation="horizontal">
                  <Checkbox
                    id={`store-${l.id}`}
                    checked={isUsed(l)}
                    disabled={save.isPending || (used.length === 1 && isUsed(l))}
                    onCheckedChange={(checked) => setPickedLanguages(all.filter((x) => (x.id === l.id ? checked : isUsed(x))).map((x) => x.id))}
                  />
                  <FieldContent>
                    <FieldTitle>{l.name}</FieldTitle>
                    <FieldDescription>{l.id}</FieldDescription>
                  </FieldContent>
                </UiField>
              </FieldLabel>
            ))}
          </FieldGroup>
        ) : null}
        {languages.data ? (
          <Field label={t("Default language")} htmlFor="store-default" hint={t("The default language shoppers see, and the language you write products and articles in.")}>
            <SelectInput
              id="store-default"
              className="w-full"
              value={value}
              onValueChange={setPicked}
              disabled={save.isPending || used.length < 2}
              options={used.map((l) => ({ value: l.id, label: l.name }))}
            />
          </Field>
        ) : null}
      </Section>
      <Section title={t("Currency and format")} description={t("Used for prices, orders and reports.")}>
        <Field label={t("Store currency")} htmlFor="currency">
          <SelectInput
            id="currency"
            className="w-full"
            value={pick.code}
            onValueChange={(code) => onPickCurrency(CURRENCIES.find((c) => c.code === code)!)}
            placeholder={t("Choose a currency")}
            disabled={save.isPending || languages.isPending}
            options={CURRENCIES.map((c) => ({ value: c.code, label: currencyLabel(c) }))}
          />
        </Field>
        {currency ? (
          <Field label={t("Amount format")} htmlFor="currency-format">
            <SelectInput
              id="currency-format"
              className="w-full"
              value={pick.decimals}
              onValueChange={(decimals) => onPickCurrency({ code: pick.code, decimals: Number(decimals) })}
              disabled={save.isPending || languages.isPending}
              options={[...new Set([0, 2, pick.decimals])].map((decimals) => ({
                value: decimals,
                label: [moneySample(currency, decimals), decimals ? t("{0} decimals", [decimals]) : t("no decimals")].join(" · "),
              }))}
            />
          </Field>
        ) : null}
        {state.hasProducts && pick.code !== saved?.code ? (
          <Notice warning>{t("Existing product prices keep their numbers; they are not converted to the new currency.")}</Notice>
        ) : null}
      </Section>
      <StepFooter>
        <NextButton pending={save.isPending} disabled={!value} />
      </StepFooter>
    </form>
  )
}

/* ---- 2. Sample data (loaded in the languages and currency of step 1) ---- */

const SAMPLE_DESCRIPTION: Record<string, string> = {
  GreenStore: t("A grocery store: vegetables, fruit, bundles and warehouses."),
  FashionStore: t("A clothing store: products with sizes, collections and warehouses."),
  BeautyStore: t("A beauty store: lipstick, skincare, perfume and tools, with shades and volumes."),
  HomeStore: t("A furniture store: sofas, tables, shelves and lamps, with fabrics and sizes."),
  ElectroStore: t("An appliance store: air conditioners, washing machines, TVs and phones, with colors and sizes."),
  Restaurant: t("A menu, add-ons, a floor plan and kitchen stations for the cash register."),
}

const EMPTY = "none"

/** The sets come in the languages of the admin; a store in another language gets the English texts. */
const hasSample = (store: Language) => ADMIN_LANGUAGES.some((l) => store.id.startsWith(`${l.id}-`))

function DataStep({ state, onNext, onBack, pickedCurrency, onLoaded }: StepProps & { pickedCurrency: CurrencyPick | null; onLoaded: (sample: string) => void }) {
  const queryClient = useQueryClient()
  const sets = useQuery({ queryKey: ["sample-data"], queryFn: () => api<{ industries: string[] }>("/api/sample-data") })
  const languages = useQuery({ queryKey: ["languages"], queryFn: () => api<Language[]>("/api/languages") })
  const [value, setValue] = useState(EMPTY)
  const [confirming, setConfirming] = useState(false)
  const [sampleCurrency, setSampleCurrency] = useState<string | null>(null)
  const defaultLanguage = languages.data?.find((l) => l.isDefault)
  const translated = (languages.data ?? []).filter((l) => l.isEnabled && !l.isDefault && hasSample(l))
  // A store with products kept its currency in step 1, so that its prices still mean the same. The sample set replaces
  // them all: it can come in the currency of the language, unless step 1 picked one.
  const suggested = state.hasProducts && !pickedCurrency && defaultLanguage ? languageCurrency(defaultLanguage.id)?.code : undefined
  const asksCurrency = value !== EMPTY && !!suggested && suggested !== state.currencyCode
  const currency = (asksCurrency ? (sampleCurrency ?? suggested) : state.currencyCode) ?? DEFAULT_CURRENCY
  const load = useMutation({
    mutationFn: () => api("/api/sample-data/reset", { method: "POST", json: { industry: value, currencyCode: asksCurrency ? currency : undefined } }),
    onSuccess: async () => {
      toast.success(t("Sample data loaded."))
      onLoaded(value)
      await queryClient.invalidateQueries()
      onNext()
    },
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (value === EMPTY) onNext()
    else if (state.hasProducts) setConfirming(true)
    else load.mutate()
  }

  return (
    <form onSubmit={submit}>
      <Section title={t("Starting data")} description={t("Sample data lets you try a complete store. You can also load it later in System > Sample data.")}>
        {state.hasProducts ? <Notice warning>{t("The store already has products. Loading sample data deletes all current products, orders, customers and content.")}</Notice> : null}
        {sets.error ? <ErrorState error={sets.error} /> : null}
        {sets.isPending ? (
          <Skeleton className="h-64 w-full" />
        ) : (
          <RadioGroup aria-label={t("Starting data")} value={value} disabled={load.isPending} onValueChange={(next) => setValue(String(next))}>
            <Choice
              id="sample-none"
              value={EMPTY}
              title={state.hasProducts ? t("Keep the current data") : t("Empty store")}
              description={state.hasProducts ? undefined : t("Start adding your own products.")}
            />
            {(sets.data?.industries ?? []).map((name) => (
              <Choice key={name} id={`sample-${name}`} value={name} title={SAMPLE_LABELS[name] ?? name} description={SAMPLE_DESCRIPTION[name]} />
            ))}
          </RadioGroup>
        )}
        {asksCurrency ? (
          <Field label={t("Store currency")} htmlFor="sample-currency" hint={t("The store uses {0}. Sample data replaces every price, so the currency can change with it.", [state.currencyCode ?? "—"])}>
            <SelectInput
              id="sample-currency"
              className="w-full"
              value={currency}
              onValueChange={setSampleCurrency}
              disabled={load.isPending}
              options={CURRENCIES.map((c) => ({ value: c.code, label: currencyLabel(c) }))}
            />
          </Field>
        ) : null}
        {defaultLanguage ? (
          <Notice>
            {t("Sample data is loaded in {0}, with prices in {1} at a reference rate.", [hasSample(defaultLanguage) ? defaultLanguage.name : "English", currency])}
            {translated.length ? ` ${t("Translations included: {0}.", [translated.map((l) => l.name).join(", ")])}` : null}
          </Notice>
        ) : null}
      </Section>
      <StepFooter onBack={onBack} onSkip={onNext} disabled={load.isPending}>
        <NextButton pending={load.isPending} pendingLabel={t("Loading…")} />
      </StepFooter>
      <ConfirmAction
        open={confirming}
        onOpenChange={setConfirming}
        title={t("Delete the current data?")}
        description={t("All products, categories, orders, customers and content will be deleted and replaced with sample data. This cannot be undone.")}
        confirmLabel={t("Delete and load sample data")}
        onConfirm={() => load.mutateAsync()}
      />
    </form>
  )
}

/* ---- 3. Storefront theme ---- */

/** The theme that suits each sample set. */
const SAMPLE_THEME: Record<string, string> = { GreenStore: "GreenStore", FashionStore: "FashionStore", BeautyStore: "BeautyStore", HomeStore: "HomeStore", ElectroStore: "ElectroStore", Restaurant: "Vibe" }

const THEME_DESCRIPTION: Record<string, string> = {
  GreenStore: t("Fresh and green. Suits food and farm produce."),
  FashionStore: t("Large type in bright blue and midnight, with a size chart. Suits clothing and shoes."),
  BeautyStore: t("Pink and rounded, with a shade picker at the top. Suits cosmetics and beauty products."),
  HomeStore: t("Calm greens, powder blue and terracotta, with a wall to paint at the top. Suits furniture and homeware."),
  ElectroStore: t("Blue and orange on white, with a slider that finds the right air conditioner. Suits appliances and electronics."),
  Vibe: t("Clean, with plenty of white space. Suits restaurants, gifts and most other stores."),
}

function ThemeStep({ onNext, onBack, sample }: StepProps & { sample: string | null }) {
  const session = useSession()
  const queryClient = useQueryClient()
  const themes = useQuery({ queryKey: ["themes"], queryFn: () => api<Theme[]>("/api/themes") })
  const [picked, setPicked] = useState<string | null>(null)
  const current = themes.data?.find((theme) => theme.isCurrent)?.name
  const suggested = themes.data?.find((theme) => theme.name === SAMPLE_THEME[sample ?? ""])?.name
  const value = picked ?? suggested ?? current ?? ""
  const save = useMutation({
    mutationFn: async () => {
      if (value !== current) await api("/api/themes/use-theme", { method: "POST", json: themes.data?.find((theme) => theme.name === value) })
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["themes"] })
      onNext()
    },
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    save.mutate()
  }
  const storefront = session.storefrontUrl.replace(/\/$/, "")

  return (
    <form onSubmit={submit}>
      <Section title={t("Store theme")} description={t("You can change it at any time without losing data.")}>
        {themes.error ? <ErrorState error={themes.error} /> : null}
        {themes.isPending ? <Skeleton className="h-64 w-full" /> : null}
        {themes.data?.length === 0 ? (
          <EmptyState
            title={t("No themes found yet")}
            description={t("The storefront (FrontStoreWeb) publishes its themes when it starts. Start it, then reload.")}
            action={
              <Button type="button" variant="outline" disabled={themes.isFetching} onClick={() => themes.refetch()}>
                {t("Reload")}
              </Button>
            }
          />
        ) : null}
        {themes.data?.length ? (
          <RadioGroup aria-label={t("Store theme")} value={value} onValueChange={(next) => setPicked(String(next))}>
            {themes.data.map((theme) => (
              <FieldLabel
                key={theme.name}
                htmlFor={`theme-${theme.name}`}
                className="has-data-checked:border-primary has-data-checked:ring-1 has-data-checked:ring-primary dark:has-data-checked:border-primary"
              >
                <UiField orientation="horizontal" className="items-start">
                  <div className="grid min-w-0 flex-1 gap-4 sm:grid-cols-[15rem_minmax(0,1fr)]">
                    <img src={theme.thumbnailUrl} alt="" className="aspect-[16/10] w-full rounded-md border object-cover object-top" />
                    <div className="flex flex-col items-start gap-2 sm:py-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <FieldTitle className="text-base">{theme.displayName}</FieldTitle>
                        {theme.isCurrent ? <Badge variant="secondary">{t("In use")}</Badge> : null}
                        {theme.name === suggested ? <Badge>{t("Matches the sample data")}</Badge> : null}
                      </div>
                      {THEME_DESCRIPTION[theme.name] ? <FieldDescription>{THEME_DESCRIPTION[theme.name]}</FieldDescription> : null}
                      <Button
                        variant="outline"
                        size="sm"
                        className="mt-auto"
                        render={<a href={`${storefront}/?previewTheme=${encodeURIComponent(theme.name)}`} target="_blank" rel="noreferrer" />}
                        nativeButton={false}
                      >
                        <EyeIcon aria-hidden /> {t("Preview")}
                      </Button>
                    </div>
                  </div>
                  <RadioGroupItem value={theme.name} id={`theme-${theme.name}`} className="m-1" />
                </UiField>
              </FieldLabel>
            ))}
          </RadioGroup>
        ) : null}
      </Section>
      <StepFooter onBack={onBack} onSkip={onNext} disabled={save.isPending}>
        <NextButton pending={save.isPending} disabled={!value} />
      </StepFooter>
    </form>
  )
}

/* ---- 4. Time zone ---- */

// Browsers still list some zones under their old names.
const ZONE_ALIAS: Record<string, string> = { "Asia/Saigon": "Asia/Ho_Chi_Minh", "Asia/Calcutta": "Asia/Kolkata", "Asia/Katmandu": "Asia/Kathmandu", "Asia/Rangoon": "Asia/Yangon" }

const browserZone = () => {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  return ZONE_ALIAS[zone] ?? zone
}

/** Capitals of the bundled languages. */
const CAPITALS = [
  { zone: "Asia/Ho_Chi_Minh", city: t("Hanoi") },
  { zone: "America/New_York", city: t("Washington, D.C.") },
  { zone: "Asia/Tokyo", city: t("Tokyo") },
  { zone: "Asia/Seoul", city: t("Seoul") },
]

/** "Asia/Tokyo · GMT+9 · 21:05" */
const zoneDetails = (zone: string) => {
  const now = new Date()
  const offset = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "shortOffset" }).formatToParts(now).find((p) => p.type === "timeZoneName")?.value
  return [zone.replaceAll("_", " "), offset, new Intl.DateTimeFormat(locale, { timeZone: zone, hour: "2-digit", minute: "2-digit" }).format(now)].filter(Boolean).join(" · ")
}

type ZoneOption = { value: string; label: string }

/** Every IANA time zone, west to east: "GMT+7 · Asia/Ho Chi Minh · Indochina Time". */
const allZones = (): ZoneOption[] => {
  const now = new Date()
  const name = (zone: string, style: "shortOffset" | "longOffset" | "longGeneric", language = "en-US") =>
    new Intl.DateTimeFormat(language, { timeZone: zone, timeZoneName: style }).formatToParts(now).find((p) => p.type === "timeZoneName")?.value ?? ""
  const minutes = (zone: string) => {
    const match = /([+-])(\d+):(\d+)/.exec(name(zone, "longOffset"))
    return match ? (match[1] === "-" ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3])) : 0
  }
  return [...new Set(["UTC", ...Intl.supportedValuesOf("timeZone").map((zone) => ZONE_ALIAS[zone] ?? zone)])]
    .map((zone) => ({ zone, offset: minutes(zone) }))
    .sort((a, b) => a.offset - b.offset || a.zone.localeCompare(b.zone))
    .map(({ zone }) => ({ value: zone, label: [name(zone, "shortOffset"), zone.replaceAll("_", " "), name(zone, "longGeneric", locale)].join(" · ") }))
}

function TimeZoneStep({ state, onNext, onBack }: StepProps) {
  const queryClient = useQueryClient()
  const machine = browserZone()
  // A new store takes the time of this computer; running the wizard again keeps the store's own.
  const [value, setValue] = useState(state.pending ? machine : state.timeZoneId)
  const save = useMutation({
    mutationFn: () => api("/api/setup/time-zone", { method: "PUT", json: { timeZoneId: value } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["setup"] })
      queryClient.invalidateQueries({ queryKey: ["settings"] })
      queryClient.invalidateQueries({ queryKey: sessionQueryKey })
      onNext()
    },
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    save.mutate()
  }
  const list = useMemo(allZones, [])
  const others = [...new Set([machine, state.pending ? machine : state.timeZoneId])].filter((zone) => !CAPITALS.some((c) => c.zone === zone))
  const zones = [...others.map((zone) => ({ zone, city: zone.split("/").at(-1)!.replaceAll("_", " ") })), ...CAPITALS]

  return (
    <form onSubmit={submit}>
      <Section title={t("Time zone")} description={t("Used for orders, invoices and daily reports.")}>
        <RadioGroup aria-label={t("Time zone")} value={value} onValueChange={(next) => setValue(String(next))}>
          {zones.map(({ zone, city }) => (
            <Choice key={zone} id={`zone-${zone}`} value={zone} title={zone === machine ? t("{0} (this computer's time)", [city]) : city} description={zoneDetails(zone)} />
          ))}
        </RadioGroup>
        <Field label={t("Other time zone")} htmlFor="time-zone" hint={t("Every time zone of the IANA standard.")}>
          <Combobox items={list} value={list.find((zone) => zone.value === value) ?? null} onValueChange={(next: ZoneOption | null) => next && setValue(next.value)}>
            <ComboboxInput id="time-zone" className="w-full" placeholder={t("Type a city or GMT, such as Singapore, GMT+8…")} onFocus={(event) => event.currentTarget.select()} />
            <ComboboxContent>
              <ComboboxEmpty>{t("No matching time zone.")}</ComboboxEmpty>
              <ComboboxList>
                {(zone: ZoneOption) => (
                  <ComboboxItem key={zone.value} value={zone}>
                    {zone.label}
                  </ComboboxItem>
                )}
              </ComboboxList>
            </ComboboxContent>
          </Combobox>
        </Field>
      </Section>
      <StepFooter onBack={onBack} disabled={save.isPending}>
        <NextButton pending={save.isPending} disabled={!value} />
      </StepFooter>
    </form>
  )
}

/* ---- 5. Administrator password ---- */

function PasswordStep({ onNext, onBack }: StepProps) {
  const queryClient = useQueryClient()
  const changed = () => {
    onNext()
    queryClient.invalidateQueries({ queryKey: ["setup"] })
  }
  return (
    <div className="grid gap-4">
      <Notice warning>{t("You are using the default password, which is public because it is in the source code. Keeping it is fine on a development machine; change it if other people can reach this page.")}</Notice>
      <ChangePasswordSection onChanged={changed} />
      <StepFooter onBack={onBack} onSkip={onNext} />
    </div>
  )
}

/* ---- 6. Payment methods ---- */

const CASH_ON_DELIVERY = "CoD"

function PaymentsStep({ state, onNext, onBack }: StepProps) {
  const queryClient = useQueryClient()
  const providers = useQuery({ queryKey: ["payments", "providers"], queryFn: () => api<Provider[]>("/api/payments-providers") })
  const [picked, setPicked] = useState<Record<string, boolean>>({})
  // A new database has every gateway on with sample keys: start from cash on delivery only.
  const untouched = state.pending && !!providers.data?.every((p) => p.isEnabled)
  const isOn = (p: Provider) => picked[p.id] ?? (untouched ? p.id === CASH_ON_DELIVERY : p.isEnabled)
  const save = useMutation({
    mutationFn: async () => {
      for (const p of providers.data ?? []) {
        if (isOn(p) !== p.isEnabled) await api(`/api/payments-providers/${p.id}/${p.isEnabled ? "disable" : "enable"}`, { method: "POST" })
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["payments", "providers"] })
      onNext()
    },
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    save.mutate()
  }

  return (
    <form onSubmit={submit}>
      <Section title={t("Payment")} description={t("The payment methods shoppers can choose at checkout.")}>
        <Notice>{t("Online gateways need your own live keys to receive money. Finish setup, enter the keys in System > Payments, then turn them on. If you skip this step, every gateway stays as it is now.")}</Notice>
        {providers.error ? <ErrorState error={providers.error} /> : null}
        {providers.isPending ? <Skeleton className="h-64 w-full" /> : null}
        {providers.data?.map((p) => (
          <SwitchField key={p.id} id={`pay-${p.id}`} label={PAYMENT_CONFIG[p.id]?.label ?? p.name} checked={isOn(p)} onCheckedChange={(on) => setPicked({ ...picked, [p.id]: on })} />
        ))}
      </Section>
      <StepFooter onBack={onBack} onSkip={onNext} disabled={save.isPending}>
        <NextButton pending={save.isPending} disabled={!providers.data} />
      </StepFooter>
    </form>
  )
}

/* ---- 7. Outgoing email ---- */

function EmailStep({ onNext, onBack }: StepProps) {
  const email = useEmailSettings()
  const { form, save, dirty } = email
  const submit = (event: FormEvent) => {
    event.preventDefault()
    // Saving stays on the step, so a test email can be sent before moving on.
    if (dirty && form) save.mutate(form)
    else onNext()
  }
  return (
    <form onSubmit={submit} noValidate>
      <p className="mb-4 text-sm text-muted-foreground">{t("The mailbox that sends every email of the store: orders, password resets, staff invitations.")}</p>
      {email.loadError ? <ErrorState error={email.loadError} /> : null}
      {form ? <EmailSettingsFields email={email} /> : email.loadError ? null : <Skeleton className="h-64 w-full" />}
      <StepFooter onBack={onBack} onSkip={email.isComplete && !dirty ? undefined : onNext} disabled={save.isPending}>
        {dirty ? (
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? t("Saving…") : t("Save configuration")}
          </Button>
        ) : (
          <NextButton pending={false} disabled={!email.isComplete} />
        )}
      </StepFooter>
    </form>
  )
}

/* ---- 8. Finish ---- */

const NEXT_THINGS = [
  { to: "/products", label: t("Add product") },
  { to: "/payments", label: t("Enter payment gateway keys") },
  { to: "/shipping", label: t("Shipping fees and carriers") },
  { to: "/warehouses", label: t("Warehouse address") },
  { to: "/account/security", label: t("Turn on two-step sign-in") },
]

function DoneStep({ onBack }: StepProps) {
  const session = useSession()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const finish = useMutation({
    mutationFn: (to: string) => api("/api/setup/complete", { method: "POST" }).then(() => to),
    onSuccess: (to) => {
      queryClient.setQueryData<Session>(sessionQueryKey, (old) => (old ? { ...old, setupPending: false } : old))
      queryClient.removeQueries({ queryKey: ["setup"] })
      navigate(to, { replace: true })
    },
  })
  return (
    <>
      <Section title={t("Your store is ready")} description={t("You can change every choice later in the System section.")}>
        <div>
          <Button variant="outline" nativeButton={false} render={<a href={session.storefrontUrl} target="_blank" rel="noreferrer" />}>
            <StoreIcon aria-hidden /> {t("Open the store")}
          </Button>
        </div>
        <div className="grid gap-2">
          <p className="font-medium">{t("What to do next")}</p>
          <div className="flex flex-wrap gap-2">
            {NEXT_THINGS.map((item) => (
              <Button key={item.to} variant="secondary" size="sm" disabled={finish.isPending} onClick={() => finish.mutate(item.to)}>
                {item.label}
              </Button>
            ))}
          </div>
        </div>
      </Section>
      <StepFooter onBack={onBack} disabled={finish.isPending}>
        <Button disabled={finish.isPending} onClick={() => finish.mutate("/")}>
          <CheckIcon aria-hidden /> {t("Go to the admin")}
        </Button>
      </StepFooter>
    </>
  )
}
