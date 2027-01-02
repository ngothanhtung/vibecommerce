import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ChevronLeftIcon, ChevronRightIcon, PlusIcon } from "lucide-react"
import { useState } from "react"
import { Link } from "react-router"
import { toast } from "sonner"
import { api } from "@/lib/api"
import { dialogBody, dialogHeaderBar } from "@/lib/dialog"
import { formatDate, formatDateTime, useMoney } from "@/lib/format"
import { locale, t } from "@/lib/i18n"
import { useCan } from "@/lib/session"
import { ORDER_STATUS } from "@/lib/labels"
import { EmptyState, ErrorState, Field, PageHeader, Section, SelectInput, SwitchField } from "@/components/common"
import { DetailList, DetailRow, DetailSection } from "@/components/detail-section"
import { NumberInput } from "@/components/number-input"
import { StatusDot, type StatusTone } from "@/components/status"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Textarea } from "@/components/ui/textarea"

/** RewardPointsSettings (app settings "RewardPoints.*"). */
type RewardPointsSettings = {
  enabled: boolean
  exchangeRate: number
  minimumPointsToUse: number
  maximumPointsPerOrder: number
  maximumRedeemedPercent: number
  pointsForPurchasesAmount: number
  pointsForPurchasesPoints: number
  purchasesPointsValidityDays: number
  minimumOrderTotal: number
  pointsForRegistration: number
  registrationPointsValidityDays: number
  activationDelay: number
  /** 0 = days, 1 = hours. */
  activationDelayPeriod: number
  displayHowMuchWillBeEarned: boolean
  /** OrderStatus value: 30 PaymentReceived, 60 Shipped, 70 Complete. */
  awardedOrderStatus: number
  pageSize: number
}

const AWARDED_STATUSES: { value: number; key: keyof typeof ORDER_STATUS }[] = [
  { value: 30, key: "PaymentReceived" },
  { value: 60, key: "Shipped" },
  { value: 70, key: "Complete" },
]

const count = (value: number) => value.toLocaleString(locale)

/** "Promotions > Reward points": the reward points program (nopCommerce-style). */
export function RewardPointsSettingsPage() {
  const queryClient = useQueryClient()
  const money = useMoney()
  const settings = useQuery({ queryKey: ["reward-points-settings"], queryFn: () => api<RewardPointsSettings>("/api/reward-points/settings") })
  const [form, setForm] = useState<RewardPointsSettings | null>(null)
  const [loaded, setLoaded] = useState<RewardPointsSettings | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  // Loaded or saved settings replace the form (adjusting state while rendering, as React recommends).
  if (settings.data && settings.data !== loaded) {
    setLoaded(settings.data)
    setForm(settings.data)
  }

  const save = useMutation({
    mutationFn: (value: RewardPointsSettings) => api("/api/reward-points/settings", { method: "PUT", json: value }),
    meta: { silent: true },
    onSuccess: () => {
      setError(null)
      toast.success(t("Reward points settings saved"))
      queryClient.invalidateQueries({ queryKey: ["reward-points-settings"] })
    },
    onError: (e) => setError(e instanceof Error ? e.message : String(e)),
  })

  if (settings.error) return <ErrorState error={settings.error} />
  if (!form) return <Skeleton className="h-96" />

  const set = <K extends keyof RewardPointsSettings>(key: K, value: RewardPointsSettings[K]) => setForm((f) => (f ? { ...f, [key]: value } : f))
  const dirty = JSON.stringify(form) !== JSON.stringify(settings.data)
  const exampleTotal = form.pointsForPurchasesAmount > 0 ? form.pointsForPurchasesAmount * 5 : 0
  const examplePoints = form.pointsForPurchasesAmount > 0 ? Math.floor(exampleTotal / form.pointsForPurchasesAmount) * form.pointsForPurchasesPoints : 0

  return (
    <>
      <PageHeader
        title={t("Reward points")}
        description={t("Customers with an account earn points when they register and buy, then use them to pay part of an order at the payment step. Canceled or refunded orders lose the points they earned and get back the points they used.")}
        actions={
          <Button disabled={!dirty || save.isPending} onClick={() => save.mutate(form)}>
            {save.isPending ? t("Saving…") : t("Save settings")}
          </Button>
        }
      />
      {error ? (
        <Alert variant="destructive" className="mb-6">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <Section title={t("General")} description={t("What a point is worth and the limits on using points.")}>
          <SwitchField
            id="rp-enabled"
            label={t("Enable reward points")}
            description={t("Off: customers neither earn nor use points; existing points are kept.")}
            checked={form.enabled}
            onCheckedChange={(value) => set("enabled", value)}
          />
          <Field label={t("Value of 1 point")} htmlFor="rp-rate" hint={t("Amount taken off for each point used.")}>
            <NumberInput id="rp-rate" money min={0} value={form.exchangeRate} onValueChange={(value) => set("exchangeRate", value ?? 0)} />
          </Field>
          <Field label={t("Minimum points to use")} htmlFor="rp-min" hint={t("Customers need at least this many points to use them. 0 = no minimum.")}>
            <NumberInput id="rp-min" decimals={0} min={0} value={form.minimumPointsToUse} onValueChange={(value) => set("minimumPointsToUse", value ?? 0)} />
          </Field>
          <Field label={t("Maximum points per order")} htmlFor="rp-max" hint={t("0 = no limit.")}>
            <NumberInput id="rp-max" decimals={0} min={0} value={form.maximumPointsPerOrder} onValueChange={(value) => set("maximumPointsPerOrder", value ?? 0)} />
          </Field>
          <Field label={t("Maximum % of the order paid with points")} htmlFor="rp-percent" hint={t("E.g. 60: points pay at most 60% of the order total. 0 = no limit.")}>
            <NumberInput id="rp-percent" decimals={2} min={0} max={100} value={form.maximumRedeemedPercent} onValueChange={(value) => set("maximumRedeemedPercent", value ?? 0)} />
          </Field>
        </Section>

        <Section
          title={t("Points for purchases")}
          description={exampleTotal ? t("Example: an order of {0} (without shipping and payment fees) earns {1} points.", [money(exampleTotal), count(examplePoints)]) : t("Enter an amount and a number of points to award points for purchases.")}
        >
          <Field label={t("For every")} htmlFor="rp-step" hint={t("Amount paid (without shipping and payment fees) for each award of points. 0 = no points for purchases.")}>
            <NumberInput id="rp-step" money min={0} value={form.pointsForPurchasesAmount} onValueChange={(value) => set("pointsForPurchasesAmount", value ?? 0)} />
          </Field>
          <Field label={t("Earn points")} htmlFor="rp-step-points">
            <NumberInput id="rp-step-points" decimals={0} min={0} value={form.pointsForPurchasesPoints} onValueChange={(value) => set("pointsForPurchasesPoints", value ?? 0)} />
          </Field>
          <Field label={t("Minimum order to earn points")} htmlFor="rp-min-order" hint={t("Order total without shipping and payment fees. 0 = no minimum.")}>
            <NumberInput id="rp-min-order" money min={0} value={form.minimumOrderTotal} onValueChange={(value) => set("minimumOrderTotal", value ?? 0)} />
          </Field>
          <Field label={t("Valid for (days)")} htmlFor="rp-purchase-days" hint={t("Days purchase points stay valid. 0 = never expire.")}>
            <NumberInput id="rp-purchase-days" decimals={0} min={0} value={form.purchasesPointsValidityDays} onValueChange={(value) => set("purchasesPointsValidityDays", value ?? 0)} />
          </Field>
          <Field label={t("Award points when the order is")} htmlFor="rp-status" hint={t("Orders earn their points when they reach this status or a later one (up to Complete).")}>
            <SelectInput
              id="rp-status"
              className="w-full"
              value={form.awardedOrderStatus}
              onValueChange={(value) => set("awardedOrderStatus", Number(value))}
              options={AWARDED_STATUSES.map((s) => ({ value: s.value, label: ORDER_STATUS[s.key].label }))}
            />
          </Field>
        </Section>

        <Section title={t("Points for registration")} description={t("Points for customers who create an account (web, apps, social login).")}>
          <Field label={t("Registration points")} htmlFor="rp-register" hint={t("0 = none.")}>
            <NumberInput id="rp-register" decimals={0} min={0} value={form.pointsForRegistration} onValueChange={(value) => set("pointsForRegistration", value ?? 0)} />
          </Field>
          <Field label={t("Valid for (days)")} htmlFor="rp-register-days" hint={t("0 = never expire.")}>
            <NumberInput id="rp-register-days" decimals={0} min={0} value={form.registrationPointsValidityDays} onValueChange={(value) => set("registrationPointsValidityDays", value ?? 0)} />
          </Field>
        </Section>

        <Section title={t("Activation and display")}>
          <Field label={t("Activate points after")} htmlFor="rp-delay" hint={t("New points become usable after this delay. 0 = right away.")}>
            <div className="flex gap-2">
              <NumberInput id="rp-delay" className="w-32" decimals={0} min={0} value={form.activationDelay} onValueChange={(value) => set("activationDelay", value ?? 0)} />
              <SelectInput
                aria-label={t("Unit")}
                value={form.activationDelayPeriod}
                onValueChange={(value) => set("activationDelayPeriod", Number(value))}
                options={[
                  { value: 0, label: t("days") },
                  { value: 1, label: t("hours") },
                ]}
              />
            </div>
          </Field>
          <SwitchField
            id="rp-display"
            label={t("Show the points to earn")}
            description={t("The payment page tells customers how many points the order will earn.")}
            checked={form.displayHowMuchWillBeEarned}
            onCheckedChange={(value) => set("displayHowMuchWillBeEarned", value)}
          />
          <Field label={t("History rows per page")} htmlFor="rp-page-size" hint={t("The “Reward points” page of the customer's account.")}>
            <NumberInput id="rp-page-size" decimals={0} min={1} max={100} value={form.pageSize} onValueChange={(value) => set("pageSize", value ?? 10)} />
          </Field>
        </Section>
      </div>
    </>
  )
}

/** RewardPointsType values. */
const TYPE_LABEL: Record<number, string> = {
  1: t("Registration bonus"),
  2: t("Earned with an order"),
  3: t("Used on an order"),
  4: t("Adjusted by the store"),
  5: t("Order points taken back"),
  6: t("Used points given back"),
  7: t("Expired"),
}

const STATE: Record<string, { label: string; tone: StatusTone }> = {
  pending: { label: t("Pending activation"), tone: "amber" },
  active: { label: t("Still valid"), tone: "green" },
  used: { label: t("Used up"), tone: "grey" },
  expired: { label: t("Expired"), tone: "red" },
}

type HistoryItem = {
  id: number
  points: number
  remainingPoints: number | null
  usedAmount: number | null
  type: number
  message: string | null
  orderId: number | null
  createdOn: string
  activatedOn: string
  endOn: string | null
  state: string | null
  createdByName: string | null
}

type CustomerRewardPoints = {
  customerId: number
  enabled: boolean
  isRegistered: boolean
  balance: number
  balanceAmount: number
  pending: number
  expiringPoints: number
  nextExpiry: string | null
  history: { items: HistoryItem[]; page: number; pageSize: number; totalCount: number }
}

const PAGE_SIZE = 10

/** A customer's points in the customer dialog: balance, ledger and a manual adjustment. */
export function CustomerRewardPointsSection({ customerId }: { customerId: number }) {
  const money = useMoney()
  const [page, setPage] = useState(1)
  const [adjusting, setAdjusting] = useState(false)
  const canAdjust = useCan()("reward-points.manage")
  const data = useQuery({
    queryKey: ["reward-points", customerId, page],
    queryFn: () => api<CustomerRewardPoints>(`/api/reward-points/customers/${customerId}?page=${page}&pageSize=${PAGE_SIZE}`),
    placeholderData: keepPreviousData,
  })
  const title = t("Reward points")
  if (data.error) return <DetailSection title={title}><div className="p-4"><ErrorState error={data.error} /></div></DetailSection>
  if (!data.data) return <Skeleton className="h-40" />

  const points = data.data
  const pages = Math.max(1, Math.ceil(points.history.totalCount / points.history.pageSize))
  return (
    <DetailSection
      title={title}
      description={points.enabled ? undefined : t("The reward points program is off.")}
      actions={
        points.isRegistered && canAdjust ? (
          <Button type="button" variant="outline" size="sm" onClick={() => setAdjusting(true)}>
            <PlusIcon />
            {t("Add / subtract points")}
          </Button>
        ) : null
      }
    >
      {!points.isRegistered ? (
        <div className="p-4">
          <EmptyState title={t("Guest account")} description={t("Only customers with an account earn and use reward points.")} />
        </div>
      ) : (
        <>
          <DetailList>
            <DetailRow label={t("Usable points")}>
              <span className="font-medium tabular-nums">{count(points.balance)}</span>{" "}
              <span className="text-muted-foreground tabular-nums">({money(points.balanceAmount)})</span>
            </DetailRow>
            <DetailRow label={t("Pending activation")}>{points.pending ? <span className="tabular-nums">{count(points.pending)}</span> : null}</DetailRow>
            <DetailRow label={t("Expiring next")}>
              {points.nextExpiry ? <span className="tabular-nums">{t("{0} points on {1}", [count(points.expiringPoints), formatDate(points.nextExpiry)])}</span> : null}
            </DetailRow>
          </DetailList>
          {points.history.totalCount ? (
            <div className="border-t">
              <Table aria-label={t("Reward points history")}>
                <TableHeader>
                  <TableRow className="bg-muted/50 hover:bg-muted/50">
                    <TableHead className="pl-4">{t("Time")}</TableHead>
                    <TableHead>{t("Content")}</TableHead>
                    <TableHead className="text-right">{t("Points")}</TableHead>
                    <TableHead className="pr-4">{t("Status")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {points.history.items.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="pl-4 align-top tabular-nums">{formatDateTime(item.createdOn)}</TableCell>
                      <TableCell className="align-top whitespace-normal">
                        {TYPE_LABEL[item.type] ?? item.type}
                        {item.orderId ? (
                          <>
                            {" · "}
                            <Link className="text-primary hover:underline" to={`/orders/${item.orderId}`}>
                              {t("Order #{0}", [item.orderId])}
                            </Link>
                          </>
                        ) : null}
                        {item.usedAmount ? <span className="block text-xs text-muted-foreground tabular-nums">{money(item.usedAmount)}</span> : null}
                        {item.message ? <span className="block text-xs text-muted-foreground">{item.message}</span> : null}
                        {item.createdByName ? <span className="block text-xs text-muted-foreground">{t("By {0}", [item.createdByName])}</span> : null}
                      </TableCell>
                      <TableCell className={`text-right align-top font-medium tabular-nums ${item.points < 0 ? "text-destructive" : ""}`}>
                        {item.points > 0 ? "+" : "−"}
                        {count(Math.abs(item.points))}
                      </TableCell>
                      <TableCell className="pr-4 align-top">
                        {item.state ? (
                          <>
                            <StatusDot tone={STATE[item.state].tone}>{STATE[item.state].label}</StatusDot>
                            <span className="block text-xs text-muted-foreground tabular-nums">
                              {item.state === "pending"
                                ? t("Usable from {0}", [formatDateTime(item.activatedOn)])
                                : item.state === "active"
                                  ? item.endOn
                                    ? t("{0} left · expires {1}", [count(item.remainingPoints ?? 0), formatDate(item.endOn)])
                                    : t("{0} left · never expires", [count(item.remainingPoints ?? 0)])
                                  : null}
                            </span>
                          </>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {pages > 1 ? (
                <div className="flex items-center justify-end gap-2 border-t px-4 py-2 text-sm">
                  <span className="text-muted-foreground">{t("Page {0}/{1}", [points.history.page, pages])}</span>
                  <Button type="button" variant="outline" size="icon-sm" aria-label={t("Previous page")} disabled={page <= 1} onClick={() => setPage(page - 1)}>
                    <ChevronLeftIcon />
                  </Button>
                  <Button type="button" variant="outline" size="icon-sm" aria-label={t("Next page")} disabled={page >= pages} onClick={() => setPage(page + 1)}>
                    <ChevronRightIcon />
                  </Button>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="border-t p-4">
              <EmptyState title={t("No reward points yet")} description={t("Customers earn points when they register and when an order reaches the awarding status.")} />
            </div>
          )}
        </>
      )}
      <AdjustPointsDialog
        customerId={customerId}
        balance={points.balance}
        open={adjusting}
        onOpenChange={setAdjusting}
        onSaved={() => setPage(1)}
      />
    </DetailSection>
  )
}

/** Adds (positive) or takes off (negative) points. No <form>: it opens inside the customer dialog's form. */
function AdjustPointsDialog({
  customerId,
  balance,
  open,
  onOpenChange,
  onSaved,
}: {
  customerId: number
  balance: number
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {/* Mounted while open only, so every opening starts empty. */}
        <AdjustPointsForm customerId={customerId} balance={balance} onClose={() => onOpenChange(false)} onSaved={onSaved} />
      </DialogContent>
    </Dialog>
  )
}

function AdjustPointsForm({ customerId, balance, onClose, onSaved }: { customerId: number; balance: number; onClose: () => void; onSaved: () => void }) {
  const queryClient = useQueryClient()
  const [points, setPoints] = useState<number | null>(null)
  const [validityDays, setValidityDays] = useState<number | null>(null)
  const [message, setMessage] = useState("")
  const [error, setError] = useState<string | null>(null)

  const save = useMutation({
    mutationFn: () => api(`/api/reward-points/customers/${customerId}/adjust`, { method: "POST", json: { points, validityDays, message } }),
    meta: { silent: true },
    onSuccess: () => {
      toast.success((points ?? 0) > 0 ? t("Added {0} points", [count(points ?? 0)]) : t("Subtracted {0} points", [count(-(points ?? 0))]))
      queryClient.invalidateQueries({ queryKey: ["reward-points", customerId] })
      onSaved()
      onClose()
    },
    onError: (e) => setError(e instanceof Error ? e.message : String(e)),
  })

  const submit = () => {
    if (!points) {
      setError(t("Enter the points to add (positive) or subtract (negative)."))
      return
    }
    if (points < 0 && -points > balance) {
      setError(t("The customer only has {0} usable points.", [count(balance)]))
      return
    }
    save.mutate()
  }

  return (
    <>
      <DialogHeader className={dialogHeaderBar}>
        <DialogTitle>{t("Add / subtract reward points")}</DialogTitle>
        <DialogDescription>{t("Positive to add, negative to subtract. Added points are usable right away. Current balance: {0} points.", [count(balance)])}</DialogDescription>
      </DialogHeader>
      <div className={`${dialogBody} grid gap-4`}>
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        <Field label={t("Number of points")} htmlFor="rp-adjust-points" required>
          <NumberInput id="rp-adjust-points" autoFocus decimals={0} allowNegative value={points} onValueChange={setPoints} />
        </Field>
        {(points ?? 0) > 0 ? (
          <Field label={t("Valid for (days)")} htmlFor="rp-adjust-days" hint={t("Empty or 0 = never expire.")}>
            <NumberInput id="rp-adjust-days" decimals={0} min={0} value={validityDays} onValueChange={setValidityDays} />
          </Field>
        ) : null}
        <Field label={t("Note")} htmlFor="rp-adjust-message" hint={t("The customer sees this note in their reward points history.")}>
          <Textarea id="rp-adjust-message" rows={2} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} />
        </Field>
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          {t("Cancel")}
        </Button>
        <Button type="button" disabled={save.isPending} onClick={submit}>
          {save.isPending ? t("Saving…") : t("Save")}
        </Button>
      </DialogFooter>
    </>
  )
}
