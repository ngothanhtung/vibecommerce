import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { MailIcon, WandSparklesIcon } from "lucide-react"
import { useEffect, useMemo, useState } from "react"
import { Link } from "react-router"
import { toast } from "sonner"
import { api } from "@/lib/api"
import { ErrorState, Field, PageHeader, Section, SelectInput } from "@/components/common"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { CURRENCIES, currencyLabel } from "@/lib/format"
import { t } from "@/lib/i18n"
import { useSession } from "@/lib/session"
import { NumberInput } from "@/components/number-input"

type Setting = { key: string; value: string }

// Labels for the settings this store uses. Unknown keys are still editable as plain text.
const KNOWN: Record<string, { label: string; hint?: string; type?: "bool" | "number" | "culture" | "currency" }> = {
  "Global.CurrencyCulture": { label: t("Currency"), hint: t("Only changes how amounts are shown: prices already entered keep their numbers, nothing is converted."), type: "currency" },
  "Global.CurrencyDecimalPlace": { label: t("Price decimal places"), type: "number" },
  "Global.DefaultCultureUI": { label: t("Store default language"), type: "culture" },
  "Global.DefaultCultureAdminUI": { label: t("Default language of the old admin"), type: "culture" },
  "Global.AssetVersion": { label: t("Static asset version"), hint: t("Increase this number so browsers reload CSS/JS.") },
  "Global.AssetBundling": { label: t("Bundle and minify CSS/JS"), type: "bool" },
  "Catalog.ProductPageSize": { label: t("Products per category page"), type: "number" },
  "Catalog.IsProductPriceIncludeTax": { label: t("Product prices include tax"), type: "bool" },
  "Catalog.IsCommentsRequireApproval": { label: t("Comments must be approved before they appear"), type: "bool" },
  "Catalog.MinimumProductQuantityForHighlighting": { label: t("Low stock warning threshold"), type: "number" },
  "Orders.PendingPaymentMinutes": { label: t("Minutes to wait for an online payment"), hint: t("An order still unpaid after this is canceled and its stock can be sold again; 0 = never. Keep it longer than the payment page of MoMo or Ngân Lượng stays open."), type: "number" },
  "Orders.ReturnRequestsEnabled": { label: t("Customers can request returns"), type: "bool" },
  "Orders.ReturnRequestDays": { label: t("Days to request a return"), hint: t("Counted from the order date; 0 = no limit. Only shipped or completed orders can be returned."), type: "number" },
  "Orders.ReturnRequestNumberMask": { label: t("Return request number format"), hint: t("For example RMA-{YYYY}{MM}-{ID}. You can use {ID}, {YYYY}, {YY}, {MM}, {DD}.") },
  "Chat.Enabled": { label: t("Live chat with customers"), hint: t("Shows the chat button in the store. Staff answer in \"Customer support\"; a role needs the permission to do so."), type: "bool" },
  "Chat.GuestHistoryHours": { label: t("Hours a guest can see a conversation"), hint: t("Counted from its last message. Customers with an account always see theirs."), type: "number" },
  "Chat.MessagesPerMinute": { label: t("Messages a minute per person"), type: "number" },
  "Chat.NewConversationsPerMinute": { label: t("New conversations a minute per address"), type: "number" },
  "Orders.ReturnRequestNotifyEmail": { label: t("Return request notification email"), hint: t("The store gets an email for each new request; leave empty to turn it off.") },
}

/** Languages offered next to the saved one (each named in its own language). */
const CULTURE_LABEL: Record<string, string> = { "en-US": "English (en-US)", "ja-JP": "日本語 (ja-JP)", "ko-KR": "한국어 (ko-KR)" }

const GROUP_LABEL: Record<string, string> = { Global: t("General"), Catalog: t("Products"), Tax: t("Tax"), ShippingTableRate: t("Shipping"), News: t("News"), Localization: t("Language"), Orders: t("Orders & returns"), Chat: t("Live chat") }

export default function SettingsPage() {
  const session = useSession()
  const queryClient = useQueryClient()
  const query = useQuery({ queryKey: ["settings"], queryFn: () => api<Setting[]>("/api/appsettings") })
  const [values, setValues] = useState<Record<string, string>>({})

  useEffect(() => {
    if (query.data) setValues(Object.fromEntries(query.data.map((s) => [s.key, s.value])))
  }, [query.data])

  const groups = useMemo(() => {
    const map = new Map<string, Setting[]>()
    for (const s of query.data ?? []) {
      const group = s.key.split(".")[0]
      map.set(group, [...(map.get(group) ?? []), s])
    }
    return [...map.entries()]
  }, [query.data])

  const dirty = query.data?.filter((s) => values[s.key] !== s.value) ?? []

  const save = useMutation({
    mutationFn: () => api("/api/appsettings", { method: "PUT", json: Object.entries(values).map(([key, value]) => ({ key, value })) }),
    onSuccess: () => {
      toast.success(t("Settings saved"))
      queryClient.invalidateQueries({ queryKey: ["settings"] })
      queryClient.invalidateQueries({ queryKey: ["session"] })
    },
  })

  if (query.error) return <ErrorState error={query.error} />

  return (
    <>
      <PageHeader
        title={t("Settings")}
        description={t("Changes apply right after saving.")}
        actions={
          <>
            {session.isAdmin ? (
              <Button variant="outline" render={<Link to="/setup" />}>
                <WandSparklesIcon />
                {t("Run setup again")}
              </Button>
            ) : null}
            <Button variant="outline" render={<Link to="/settings/email" />}>
              <MailIcon />
              {t("Outgoing email")}
            </Button>
            <Button disabled={!dirty.length || save.isPending} onClick={() => save.mutate()}>
              {save.isPending ? t("Saving…") : dirty.length ? t("Save {0} changes", [dirty.length]) : t("Save settings")}
            </Button>
          </>
        }
      />
      {!query.data ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <div className="grid gap-6 lg:grid-cols-2 2xl:grid-cols-3">
          {groups.map(([group, settings]) => (
            <Section key={group} title={GROUP_LABEL[group] ?? group}>
              {settings.map((s) => {
                const meta = KNOWN[s.key]
                const id = `setting-${s.key}`
                const value = values[s.key] ?? ""
                const onChange = (next: string) => setValues((v) => ({ ...v, [s.key]: next }))
                return (
                  <Field key={s.key} label={meta?.label ?? s.key} htmlFor={id} hint={meta?.hint ?? (meta ? s.key : undefined)}>
                    {meta?.type === "bool" ? (
                      <SelectInput
                        id={id}
                        className="w-full"
                        value={value.toLowerCase()}
                        onValueChange={onChange}
                        options={[
                          { value: "true", label: t("On") },
                          { value: "false", label: t("Off") },
                        ]}
                      />
                    ) : meta?.type === "currency" ? (
                      <SelectInput
                        id={id}
                        className="w-full"
                        value={value}
                        onValueChange={(next) => {
                          const decimals = CURRENCIES.find((c) => c.culture === next)?.decimals
                          setValues((v) => ({ ...v, [s.key]: next, ...(decimals === undefined ? {} : { "Global.CurrencyDecimalPlace": String(decimals) }) }))
                        }}
                        options={[
                          ...CURRENCIES.map((c) => ({ value: c.culture, label: currencyLabel(c) })),
                          ...(value && !CURRENCIES.some((c) => c.culture === value) ? [{ value, label: value }] : []),
                        ]}
                      />
                    ) : meta?.type === "culture" ? (
                      <SelectInput
                        id={id}
                        className="w-full"
                        value={value}
                        onValueChange={onChange}
                        options={[...new Set(["vi-VN", ...Object.keys(CULTURE_LABEL), value])]
                          .filter(Boolean)
                          .map((c) => ({ value: c, label: c === "vi-VN" ? t("Vietnamese (vi-VN)") : (CULTURE_LABEL[c] ?? c) }))}
                      />
                    ) : (
                      meta?.type === "number" ? (
                      <NumberInput id={id} decimals={0} value={value === "" ? null : Number(value)} onValueChange={(v) => onChange(v === null ? "" : String(v))} />
                    ) : (
                      <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} />
                    )
                    )}
                  </Field>
                )
              })}
            </Section>
          ))}
        </div>
      )}
    </>
  )
}
