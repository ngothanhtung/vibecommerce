import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { CheckIcon, RefreshCwIcon, TriangleAlertIcon } from "lucide-react"
import { useState } from "react"
import { useNavigate, useParams } from "react-router"
import { toast } from "sonner"
import { api } from "@/lib/api"
import { formatDateTime, useMoney } from "@/lib/format"
import { t, translateMessage } from "@/lib/i18n"
import { paymentMethodLabel } from "@/lib/labels"
import { Can } from "@/lib/session"
import { Field, SelectInput, SwitchField } from "@/components/common"
import { DialogForm, DialogLoading, useRouteDialog } from "@/components/form-dialog"
import { NumberInput } from "@/components/number-input"
import { StatusChip, type StatusTone } from "@/components/status"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table"
import { Textarea } from "@/components/ui/textarea"

type RefundSource = {
  /** null = the cash collected on delivery. */
  paymentId: number | null
  paymentMethod: string
  gatewayTransactionId: string | null
  paidAmount: number
  refundableAmount: number
  /** The gateway gives the money back itself. */
  automatic: boolean
}

export type Refund = {
  id: number
  paymentMethod: string
  amount: number
  reason: string
  note: string | null
  /** 10 pending, 20 succeeded, 30 failed. */
  status: number
  isManual: boolean
  gatewayAmount: string | null
  gatewayCurrency: string | null
  gatewayRefundId: string | null
  message: string | null
  createdOn: string
  createdByName: string | null
  completedOn: string | null
  warning: string | null
}

export type OrderRefunds = {
  paidAmount: number
  refundedAmount: number
  pendingAmount: number
  refundableAmount: number
  problem: string | null
  sources: RefundSource[]
  refunds: Refund[]
}

const PENDING = 10
const SUCCEEDED = 20

const REFUND_STATUS: Record<number, { label: string; tone: StatusTone }> = {
  10: { label: t("Awaiting result"), tone: "amber" },
  20: { label: t("Refunded"), tone: "green" },
  30: { label: t("Refund failed"), tone: "red" },
}

const REASONS: { value: string; label: string }[] = [
  { value: "customer-request", label: t("Customer changed their mind") },
  { value: "returned", label: t("Customer return") },
  { value: "out-of-stock", label: t("Out of stock") },
  { value: "damaged", label: t("Faulty or damaged item") },
  { value: "duplicate", label: t("Duplicate payment") },
  { value: "other", label: t("Other reason") },
]

const reasonLabel = (reason: string) => REASONS.find((r) => r.value === reason)?.label ?? reason

export function useOrderRefunds(id: string | undefined) {
  return useQuery({ queryKey: ["order", id, "refunds"], queryFn: () => api<OrderRefunds>(`/api/orders/${id}/refunds`) })
}

function useRefreshOrder(id: string | undefined) {
  const queryClient = useQueryClient()
  return () => {
    queryClient.invalidateQueries({ queryKey: ["order", id] })
    queryClient.invalidateQueries({ queryKey: ["orders"] })
  }
}

/** Says what happened to the money, which is not always "done". */
function announce(refund: Refund) {
  if (refund.warning) toast.warning(translateMessage(refund.warning))
  else if (refund.status === SUCCEEDED) toast.success(t("Refunded"))
  else if (refund.status === PENDING) toast.warning(refund.message ? translateMessage(refund.message) : t("No result from the payment gateway yet. Do not refund again; check back later."))
  else toast.error(refund.message ? translateMessage(refund.message) : t("The payment gateway refused the refund."))
}

function RefundStatusChip({ status }: { status: number }) {
  return <StatusChip tone={REFUND_STATUS[status]?.tone ?? "grey"}>{REFUND_STATUS[status]?.label ?? status}</StatusChip>
}

/** The refunds of an order, under its payments. */
export function OrderRefundList({ orderId, refunds }: { orderId: string; refunds: Refund[] }) {
  const money = useMoney()
  const navigate = useNavigate()
  const refresh = useRefreshOrder(orderId)
  const check = useMutation({
    mutationFn: (refundId: number) => api<Refund>(`/api/orders/${orderId}/refunds/${refundId}/check`, { method: "POST" }),
    onSuccess: (refund) => {
      announce(refund)
      refresh()
    },
  })

  if (!refunds.length) return null
  return (
    <Table aria-label={t("Refunds")} className="border-t">
      <TableBody>
        {refunds.map((r) => (
          <TableRow key={r.id} className="hover:bg-transparent">
            <TableCell className="pl-4 whitespace-normal">
              <span className="block font-medium">{t("Refund: {0}", [reasonLabel(r.reason)])}</span>
              <span className="my-1 block sm:hidden">
                <RefundStatusChip status={r.status} />
              </span>
              <span className="block text-muted-foreground">
                {[
                  formatDateTime(r.createdOn),
                  r.createdByName,
                  r.isManual ? t("Recorded by hand") : paymentMethodLabel(r.paymentMethod),
                  r.gatewayRefundId,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              {r.note ? <span className="block text-muted-foreground">{r.note}</span> : null}
              {r.message ? <span className="block text-muted-foreground">{translateMessage(r.message)}</span> : null}
              {r.status === PENDING ? (
                <Can permission="orders.refund">
                  <span className="mt-2 flex flex-wrap gap-2">
                    {r.isManual ? null : (
                      <Button variant="outline" size="sm" disabled={check.isPending} onClick={() => check.mutate(r.id)}>
                        <RefreshCwIcon aria-hidden /> {t("Check again")}
                      </Button>
                    )}
                    <Button variant="outline" size="sm" onClick={() => navigate(`refunds/${r.id}`)}>
                      <CheckIcon aria-hidden /> {t("Confirm result")}
                    </Button>
                  </span>
                </Can>
              ) : null}
            </TableCell>
            <TableCell className="hidden w-40 align-top sm:table-cell">
              <RefundStatusChip status={r.status} />
            </TableCell>
            <TableCell className="pr-4 sm:w-32 text-right align-top tabular-nums">
              −{money(r.amount)}
              {/* Charged in another currency than the store's. */}
              {r.gatewayAmount && Number(r.gatewayAmount) !== r.amount ? (
                <span className="block text-muted-foreground">
                  {r.gatewayAmount} {r.gatewayCurrency}
                </span>
              ) : null}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

const sourceKey = (s: RefundSource) => String(s.paymentId ?? "cod")

/** "Refund": nested dialog over the order detail. */
export function OrderRefundPage() {
  const { id } = useParams()
  // A query of its own, never cached: the form always opens with what is left right now, and stays open while the rest reloads.
  const refunds = useQuery({ queryKey: ["order", id, "refund-form"], queryFn: () => api<OrderRefunds>(`/api/orders/${id}/refunds`), gcTime: 0 })
  if (!refunds.data) return <DialogLoading title={t("Refund")} error={refunds.error} />
  return <RefundForm orderId={id!} data={refunds.data} />
}

function RefundForm({ orderId, data }: { orderId: string; data: OrderRefunds }) {
  const { close } = useRouteDialog()
  const money = useMoney()
  const refresh = useRefreshOrder(orderId)
  // The figures the form was opened with: a reload in the background must not change an amount being typed.
  const [initial] = useState(data)
  const sources = initial.sources.filter((s) => s.refundableAmount > 0)
  // One key per opened form: sending it again (double click, lost answer) is the same refund.
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID())
  const [selected, setSelected] = useState(sources.length ? sourceKey(sources[0]) : "")
  const source = sources.find((s) => sourceKey(s) === selected)
  const [amount, setAmount] = useState<number | null>(source?.refundableAmount ?? null)
  const [reason, setReason] = useState("")
  const [note, setNote] = useState("")
  const [byHand, setByHand] = useState(false)
  const [setOrderRefunded, setSetOrderRefunded] = useState(true)
  const [refused, setRefused] = useState<string>()

  const isManual = !source?.automatic || byHand
  const everything = amount !== null && amount === initial.refundableAmount && initial.pendingAmount === 0
  const tooMuch = !!source && amount !== null && amount > source.refundableAmount
  const needsNote = reason === "other"

  const refund = useMutation({
    mutationFn: () =>
      api<Refund>(`/api/orders/${orderId}/refunds`, {
        method: "POST",
        json: { paymentId: source!.paymentId, amount, reason, note: note.trim() || null, isManual, setOrderRefunded: everything && setOrderRefunded, requestKey },
      }),
    onSuccess: (result) => {
      refresh()
      if (result.status === PENDING || result.status === SUCCEEDED) {
        announce(result)
        close()
      } else {
        // That attempt is over: the next one is a refund of its own.
        setRefused(result.message ? translateMessage(result.message) : t("The payment gateway refused the refund."))
        setRequestKey(crypto.randomUUID())
      }
    },
  })

  const problem = initial.problem ? translateMessage(initial.problem) : !source ? t("This order has nothing left to refund.") : undefined

  return (
    <DialogForm
      title={t("Refund")}
      description={t("Order #{0}", [orderId])}
      onSubmit={(event) => {
        event.preventDefault()
        setRefused(undefined)
        refund.mutate()
      }}
      submitting={refund.isPending}
      submitDisabled={!!problem || !amount || tooMuch || !reason || (needsNote && !note.trim())}
      submitLabel={isManual ? t("Record refund of {0}", [money(amount ?? 0)]) : t("Refund {0}", [money(amount ?? 0)])}
    >
      {problem ? (
        <Alert>
          <TriangleAlertIcon aria-hidden />
          <AlertDescription>{problem}</AlertDescription>
        </Alert>
      ) : (
        <div className="grid gap-4">
          {refused ? (
            <Alert variant="destructive">
              <TriangleAlertIcon aria-hidden />
              <AlertTitle>{t("The refund did not go through")}</AlertTitle>
              <AlertDescription>{refused}</AlertDescription>
            </Alert>
          ) : null}
          {initial.pendingAmount > 0 ? (
            <Alert>
              <TriangleAlertIcon aria-hidden />
              <AlertDescription>{t("{0} is awaiting a refund result and is not included in what is left.", [money(initial.pendingAmount)])}</AlertDescription>
            </Alert>
          ) : null}
          <Field label={t("Payment to refund")} htmlFor="refund-source">
            <SelectInput
              id="refund-source"
              className="w-full"
              value={selected}
              onValueChange={(value) => {
                setSelected(value)
                setAmount(sources.find((s) => sourceKey(s) === value)?.refundableAmount ?? null)
                setByHand(false)
              }}
              options={sources.map((s) => ({
                value: sourceKey(s),
                label: t("{0}, {1} refundable", [paymentMethodLabel(s.paymentMethod), money(s.refundableAmount)]),
              }))}
            />
          </Field>
          <Field
            label={t("Refund amount")}
            htmlFor="refund-amount"
            required
            error={tooMuch ? t("At most {0}.", [money(source!.refundableAmount)]) : undefined}
            hint={t("Refund part or all of it, at most {0}.", [money(source!.refundableAmount)])}
          >
            <NumberInput id="refund-amount" money min={0} value={amount} onValueChange={setAmount} />
          </Field>
          <Field label={t("Reason")} htmlFor="refund-reason" required>
            <SelectInput id="refund-reason" className="w-full" value={reason} onValueChange={setReason} placeholder={t("Choose a reason")} options={REASONS} />
          </Field>
          <Field label={t("Note")} htmlFor="refund-note" required={needsNote} hint={t("Only staff can see this.")}>
            <Textarea id="refund-note" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          {source!.automatic ? (
            <SwitchField
              id="refund-manual"
              label={t("Refunded elsewhere")}
              description={t("Turn on if you already paid the customer back another way: this is only recorded, the payment gateway is not called.")}
              checked={byHand}
              onCheckedChange={setByHand}
            />
          ) : (
            <Alert>
              <TriangleAlertIcon aria-hidden />
              <AlertDescription>
                {source!.paymentMethod === "PosCash"
                  ? t("Give the customer the cash, then record it here. If it comes from a drawer with an open shift, also record a pay-out on the register so the closing cash matches.")
                  : t("This method cannot refund automatically. Pay the customer back first (cash, bank transfer or the gateway's own site), then record it here.")}
              </AlertDescription>
            </Alert>
          )}
          {everything ? (
            <SwitchField
              id="refund-status"
              label={t("Set the order to Refunded")}
              description={t("Stock held for the order is released; reward points and gift cards used on it go back to the customer.")}
              checked={setOrderRefunded}
              onCheckedChange={setSetOrderRefunded}
            />
          ) : null}
        </div>
      )}
    </DialogForm>
  )
}

/** Settles a refund whose outcome never came back, after looking it up at the gateway. */
export function OrderRefundResolvePage() {
  const { id, refundId } = useParams()
  const { close } = useRouteDialog()
  const money = useMoney()
  const refresh = useRefreshOrder(id)
  const refunds = useOrderRefunds(id)
  const [outcome, setOutcome] = useState("")
  const [note, setNote] = useState("")
  const resolve = useMutation({
    mutationFn: () => api<Refund>(`/api/orders/${id}/refunds/${refundId}`, { method: "PUT", json: { succeeded: outcome === "yes", note: note.trim() } }),
    onSuccess: (refund) => {
      if (refund.warning) toast.warning(translateMessage(refund.warning))
      else toast.success(t("Refund result saved"))
      refresh()
      close()
    },
  })

  const refund = refunds.data?.refunds.find((r) => r.id === Number(refundId))
  if (!refund) return <DialogLoading title={t("Confirm result")} error={refunds.error ?? (refunds.data ? new Error(t("This refund was not found.")) : undefined)} />

  return (
    <DialogForm
      title={t("Confirm result")}
      description={t("Refund of {0} for order #{1}", [money(refund.amount), id])}
      onSubmit={(event) => {
        event.preventDefault()
        resolve.mutate()
      }}
      submitting={resolve.isPending}
      submitDisabled={refund.status !== PENDING || !outcome || !note.trim()}
    >
      <div className="grid gap-4">
        <Alert>
          <TriangleAlertIcon aria-hidden />
          <AlertDescription>{t("Confirm only after looking up the transaction on the payment gateway's own site. A wrong answer can refund the customer twice or not at all.")}</AlertDescription>
        </Alert>
        <Field label={t("Result")} htmlFor="resolve-outcome" required>
          <SelectInput
            id="resolve-outcome"
            className="w-full"
            value={outcome}
            onValueChange={setOutcome}
            placeholder={t("— Choose —")}
            options={[
              { value: "yes", label: t("The customer got the money back") },
              { value: "no", label: t("The money was not refunded") },
            ]}
          />
        </Field>
        <Field label={t("Note")} htmlFor="resolve-note" required hint={t("Note where you checked, for example the refund transaction number.")}>
          <Textarea id="resolve-note" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </DialogForm>
  )
}
