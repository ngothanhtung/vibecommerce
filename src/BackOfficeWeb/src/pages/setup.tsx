import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowLeftIcon, ArrowRightIcon, CheckIcon, EyeIcon, InfoIcon, StoreIcon, TriangleAlertIcon, XIcon } from "lucide-react"
import { useState, type FormEvent, type ReactNode } from "react"
import { Link, Navigate, useNavigate, useSearchParams } from "react-router"
import { toast } from "sonner"
import { ErrorState, EmptyState, Section, SwitchField } from "@/components/common"
import { ConfirmAction } from "@/components/confirm"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { FieldContent, FieldDescription, FieldLabel, FieldTitle, Field as UiField } from "@/components/ui/field"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Skeleton } from "@/components/ui/skeleton"
import { api } from "@/lib/api"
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
}

type StepKey = "language" | "data" | "theme" | "timezone" | "password" | "payments" | "email" | "done"

const STEPS: { key: StepKey; label: string; optional?: boolean }[] = [
  { key: "language", label: t("Ngôn ngữ") },
  { key: "data", label: t("Dữ liệu ban đầu"), optional: true },
  { key: "theme", label: t("Giao diện cửa hàng"), optional: true },
  { key: "timezone", label: t("Múi giờ") },
  { key: "password", label: t("Mật khẩu quản trị"), optional: true },
  { key: "payments", label: t("Thanh toán"), optional: true },
  { key: "email", label: t("Email gửi đi"), optional: true },
  { key: "done", label: t("Hoàn tất") },
]

type StepProps = { state: SetupState; onNext: () => void; onBack?: () => void }

export default function SetupPage() {
  const session = useSession()
  const [params, setParams] = useSearchParams()
  const [sample, setSample] = useState<string | null>(null)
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
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground">
              <StoreIcon className="size-5" aria-hidden />
            </span>
            <div className="min-w-0 leading-tight">
              <h1 className="font-medium">{t("Thiết lập cửa hàng")}</h1>
              <p className="text-sm text-muted-foreground">{t("Bước {0}/{1}: {2}", [index + 1, steps.length, step.label])}</p>
            </div>
          </div>
          <nav aria-label={t("Các bước thiết lập")} className="hidden lg:block">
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
              <XIcon aria-hidden /> {t("Thoát thiết lập")}
            </Button>
          ) : null}
        </aside>

        <div className="min-w-0">
          {query.error ? <ErrorState error={query.error} /> : null}
          {!props && !query.error ? <Skeleton className="h-80 w-full" /> : null}
          {props && step.key === "language" ? <LanguageStep {...props} /> : null}
          {props && step.key === "data" ? <DataStep {...props} onLoaded={setSample} /> : null}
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
          <ArrowLeftIcon aria-hidden /> {t("Quay lại")}
        </Button>
      ) : null}
      <div className="ml-auto flex flex-wrap gap-2">
        {onSkip ? (
          <Button type="button" variant="outline" disabled={disabled} onClick={onSkip}>
            {t("Bỏ qua")}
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
      {pending ? (pendingLabel ?? t("Đang lưu…")) : t("Tiếp tục")}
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

/* ---- 1. Languages ---- */

function LanguageStep({ onNext }: StepProps) {
  const queryClient = useQueryClient()
  const languages = useQuery({ queryKey: ["languages"], queryFn: () => api<Language[]>("/api/languages") })
  const [picked, setPicked] = useState<string | null>(null)
  const current = languages.data?.find((l) => l.isDefault)?.id ?? ""
  const value = picked ?? current
  const save = useMutation({
    mutationFn: async () => {
      if (value !== current) await api(`/api/languages/${value}/default`, { method: "POST" })
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["languages"] })
      queryClient.invalidateQueries({ queryKey: ["themes"] }) // their pictures are in the store's language
      onNext()
    },
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    save.mutate()
  }

  return (
    <form onSubmit={submit} className="grid gap-6">
      <Section title={t("Ngôn ngữ trang quản trị")} description={t("Áp dụng ngay, chỉ cho trình duyệt này.")}>
        <RadioGroup aria-label={t("Ngôn ngữ trang quản trị")} className="sm:grid-cols-2" value={language} onValueChange={(next) => setLanguage(next as AdminLanguage)}>
          {ADMIN_LANGUAGES.map((l) => (
            <Choice key={l.id} id={`admin-${l.id}`} value={l.id} title={l.label} />
          ))}
        </RadioGroup>
      </Section>
      <Section title={t("Ngôn ngữ cửa hàng")} description={t("Ngôn ngữ mặc định khách nhìn thấy và là ngôn ngữ bạn nhập sản phẩm, bài viết.")}>
        {languages.error ? <ErrorState error={languages.error} /> : null}
        {languages.isPending ? <Skeleton className="h-16 w-full" /> : null}
        {languages.data ? (
          <RadioGroup aria-label={t("Ngôn ngữ cửa hàng")} className="sm:grid-cols-2" value={value} onValueChange={(next) => setPicked(String(next))}>
            {languages.data
              .filter((l) => l.isEnabled)
              .map((l) => (
                <Choice key={l.id} id={`store-${l.id}`} value={l.id} title={l.name} description={l.id} />
              ))}
          </RadioGroup>
        ) : null}
      </Section>
      <StepFooter>
        <NextButton pending={save.isPending} disabled={!value} />
      </StepFooter>
    </form>
  )
}

/* ---- 2. Sample data ---- */

const SAMPLE_DESCRIPTION: Record<string, string> = {
  GreenStore: t("Cửa hàng thực phẩm: rau, củ, trái cây, combo, kho hàng."),
  FashionStore: t("Cửa hàng quần áo: sản phẩm có size, bộ sưu tập, kho hàng."),
  Restaurant: t("Thực đơn, món thêm, sơ đồ bàn và bếp cho máy bán hàng."),
}

const EMPTY = "none"

/** The sets come in the languages of the admin; a store in another language gets the English texts. */
const sampleLanguage = (store: Language) => ADMIN_LANGUAGES.some((l) => store.id.startsWith(`${l.id}-`)) ? store.name : "English"

function DataStep({ state, onNext, onBack, onLoaded }: StepProps & { onLoaded: (sample: string) => void }) {
  const queryClient = useQueryClient()
  const sets = useQuery({ queryKey: ["sample-data"], queryFn: () => api<{ industries: string[] }>("/api/sample-data") })
  const languages = useQuery({ queryKey: ["languages"], queryFn: () => api<Language[]>("/api/languages") })
  const [value, setValue] = useState(EMPTY)
  const [confirming, setConfirming] = useState(false)
  const load = useMutation({
    mutationFn: () => api("/api/sample-data/reset", { method: "POST", json: { industry: value } }),
    onSuccess: async () => {
      toast.success(t("Đã nạp dữ liệu mẫu."))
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
  const defaultLanguage = languages.data?.find((l) => l.isDefault)

  return (
    <form onSubmit={submit}>
      <Section title={t("Dữ liệu ban đầu")} description={t("Dữ liệu mẫu giúp bạn xem thử một cửa hàng hoàn chỉnh. Có thể nạp sau ở Hệ thống > Dữ liệu mẫu.")}>
        {state.hasProducts ? <Notice warning>{t("Cửa hàng đã có sản phẩm. Nạp dữ liệu mẫu sẽ xoá toàn bộ sản phẩm, đơn hàng, khách hàng và nội dung hiện có.")}</Notice> : null}
        {sets.error ? <ErrorState error={sets.error} /> : null}
        {sets.isPending ? (
          <Skeleton className="h-64 w-full" />
        ) : (
          <RadioGroup aria-label={t("Dữ liệu ban đầu")} value={value} disabled={load.isPending} onValueChange={(next) => setValue(String(next))}>
            <Choice
              id="sample-none"
              value={EMPTY}
              title={state.hasProducts ? t("Giữ dữ liệu hiện có") : t("Cửa hàng trống")}
              description={state.hasProducts ? undefined : t("Bắt đầu nhập sản phẩm của bạn.")}
            />
            {(sets.data?.industries ?? []).map((name) => (
              <Choice key={name} id={`sample-${name}`} value={name} title={SAMPLE_LABELS[name] ?? name} description={SAMPLE_DESCRIPTION[name]} />
            ))}
          </RadioGroup>
        )}
        {defaultLanguage ? <Notice>{t("Sản phẩm, danh mục và nội dung mẫu được nạp bằng ngôn ngữ của cửa hàng: {0}.", [sampleLanguage(defaultLanguage)])}</Notice> : null}
      </Section>
      <StepFooter onBack={onBack} onSkip={onNext} disabled={load.isPending}>
        <NextButton pending={load.isPending} pendingLabel={t("Đang nạp…")} />
      </StepFooter>
      <ConfirmAction
        open={confirming}
        onOpenChange={setConfirming}
        title={t("Xoá dữ liệu hiện tại?")}
        description={t("Toàn bộ sản phẩm, danh mục, đơn hàng, khách hàng và nội dung sẽ bị xoá và thay bằng dữ liệu mẫu. Không hoàn tác được.")}
        confirmLabel={t("Xoá và nạp dữ liệu mẫu")}
        onConfirm={() => load.mutateAsync()}
      />
    </form>
  )
}

/* ---- 3. Storefront theme ---- */

/** The theme that suits each sample set. */
const SAMPLE_THEME: Record<string, string> = { GreenStore: "GreenStore", FashionStore: "FashionStore", Restaurant: "Vibe" }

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
      <Section title={t("Giao diện cửa hàng")} description={t("Có thể đổi bất cứ lúc nào, dữ liệu giữ nguyên.")}>
        {themes.error ? <ErrorState error={themes.error} /> : null}
        {themes.isPending ? <Skeleton className="h-64 w-full" /> : null}
        {themes.data?.length === 0 ? (
          <EmptyState
            title={t("Chưa thấy giao diện nào")}
            description={t("Danh sách giao diện do cửa hàng (FrontStoreWeb) gửi lên khi khởi động. Hãy chạy cửa hàng rồi tải lại.")}
            action={
              <Button type="button" variant="outline" disabled={themes.isFetching} onClick={() => themes.refetch()}>
                {t("Tải lại")}
              </Button>
            }
          />
        ) : null}
        {themes.data?.length ? (
          <RadioGroup aria-label={t("Giao diện cửa hàng")} value={value} onValueChange={(next) => setPicked(String(next))}>
            {themes.data.map((theme) => (
              <FieldLabel key={theme.name} htmlFor={`theme-${theme.name}`}>
                <UiField orientation="horizontal">
                  <RadioGroupItem value={theme.name} id={`theme-${theme.name}`} />
                  <div className="grid min-w-0 flex-1 gap-4 sm:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
                    <img src={theme.thumbnailUrl} alt="" className="aspect-[4/3] w-full rounded-md border object-cover object-top" />
                    <div className="grid content-start justify-items-start gap-2">
                      <FieldTitle>{theme.displayName}</FieldTitle>
                      {theme.isCurrent ? <Badge variant="secondary">{t("Đang dùng")}</Badge> : null}
                      {theme.name === suggested ? <Badge variant="secondary">{t("Hợp với dữ liệu mẫu")}</Badge> : null}
                      <Button
                        variant="outline"
                        size="sm"
                        render={<a href={`${storefront}/?previewTheme=${encodeURIComponent(theme.name)}`} target="_blank" rel="noreferrer" />}
                        nativeButton={false}
                      >
                        <EyeIcon aria-hidden /> {t("Xem thử")}
                      </Button>
                    </div>
                  </div>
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

/* ---- 4. Time zone (the currency comes with the data of step 2) ---- */

// Browsers still list some zones under their old names.
const ZONE_ALIAS: Record<string, string> = { "Asia/Saigon": "Asia/Ho_Chi_Minh", "Asia/Calcutta": "Asia/Kolkata", "Asia/Katmandu": "Asia/Kathmandu", "Asia/Rangoon": "Asia/Yangon" }

const browserZone = () => {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  return ZONE_ALIAS[zone] ?? zone
}

/** Capitals of the bundled languages. */
const CAPITALS = [
  { zone: "Asia/Ho_Chi_Minh", city: t("Hà Nội") },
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
  const others = [...new Set([machine, state.pending ? machine : state.timeZoneId])].filter((zone) => !CAPITALS.some((c) => c.zone === zone))
  const zones = [...others.map((zone) => ({ zone, city: zone.split("/").at(-1)!.replaceAll("_", " ") })), ...CAPITALS]

  return (
    <form onSubmit={submit}>
      <Section title={t("Múi giờ")} description={t("Dùng cho đơn hàng, hoá đơn và báo cáo theo ngày. Múi giờ khác đặt ở Hệ thống > Cài đặt.")}>
        <RadioGroup aria-label={t("Múi giờ")} value={value} onValueChange={(next) => setValue(String(next))}>
          {zones.map(({ zone, city }) => (
            <Choice key={zone} id={`zone-${zone}`} value={zone} title={zone === machine ? t("{0} (giờ của máy này)", [city]) : city} description={zoneDetails(zone)} />
          ))}
        </RadioGroup>
        <Notice>{t("Tiền tệ đi theo dữ liệu ở bước trước: dữ liệu mẫu và cửa hàng mới dùng VND. Đổi ở Hệ thống > Cài đặt.")}</Notice>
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
      <Notice warning>{t("Bạn đang dùng mật khẩu mặc định, ai cũng biết vì nó nằm trong mã nguồn. Trên máy dev có thể giữ lại; nên đổi nếu người khác truy cập được trang này.")}</Notice>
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
      <Section title={t("Thanh toán")} description={t("Các hình thức khách được chọn khi đặt hàng.")}>
        <Notice>{t("Cổng thanh toán trực tuyến cần khoá thật của bạn mới nhận được tiền. Nhập khoá ở Hệ thống > Thanh toán sau khi thiết lập xong rồi hãy bật. Nếu bỏ qua, các cổng giữ nguyên trạng thái hiện tại.")}</Notice>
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
      <p className="mb-4 text-sm text-muted-foreground">{t("Hộp thư dùng để gửi mọi email của cửa hàng: đơn hàng, đặt lại mật khẩu, lời mời nhân sự.")}</p>
      {email.loadError ? <ErrorState error={email.loadError} /> : null}
      {form ? <EmailSettingsFields email={email} /> : email.loadError ? null : <Skeleton className="h-64 w-full" />}
      <StepFooter onBack={onBack} onSkip={email.hasPassword && !dirty ? undefined : onNext} disabled={save.isPending}>
        {dirty ? (
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? t("Đang lưu…") : t("Lưu cấu hình")}
          </Button>
        ) : (
          <NextButton pending={false} disabled={!email.hasPassword} />
        )}
      </StepFooter>
    </form>
  )
}

/* ---- 8. Finish ---- */

const NEXT_THINGS = [
  { to: "/products", label: t("Thêm sản phẩm") },
  { to: "/payments", label: t("Nhập khoá cổng thanh toán") },
  { to: "/shipping", label: t("Phí và đơn vị vận chuyển") },
  { to: "/warehouses", label: t("Địa chỉ kho hàng") },
  { to: "/account/security", label: t("Bật xác thực hai bước") },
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
      <Section title={t("Cửa hàng đã sẵn sàng")} description={t("Mọi lựa chọn đều sửa được sau trong nhóm Hệ thống.")}>
        <div>
          <Button variant="outline" nativeButton={false} render={<a href={session.storefrontUrl} target="_blank" rel="noreferrer" />}>
            <StoreIcon aria-hidden /> {t("Mở cửa hàng")}
          </Button>
        </div>
        <div className="grid gap-2">
          <p className="font-medium">{t("Việc nên làm tiếp")}</p>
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
          <CheckIcon aria-hidden /> {t("Vào trang quản trị")}
        </Button>
      </StepFooter>
    </>
  )
}
