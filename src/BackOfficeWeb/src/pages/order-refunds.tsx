import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { CheckIcon, RefreshCwIcon, TriangleAlertIcon } from "lucide-react"
import { useState } from "react"
import { useNavigate, useParams } from "react-router"
import { toast } from "sonner"
import { api } from "@/lib/api"
import { formatDateTime, useMoney } from "@/lib/format"
import { t } from "@/lib/i18n"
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
  10: { label: t("Chờ kết quả"), tone: "amber" },
  20: { label: t("Đã hoàn"), tone: "green" },
  30: { label: t("Không hoàn được"), tone: "red" },
}

const REASONS: { value: string; label: string }[] = [
  { value: "customer-request", label: t("Khách đổi ý") },
  { value: "returned", label: t("Khách trả hàng") },
  { value: "out-of-stock", label: t("Hết hàng") },
  { value: "damaged", label: t("Hàng lỗi hoặc hỏng") },
  { value: "duplicate", label: t("Thanh toán trùng") },
  { value: "other", label: t("Lý do khác") },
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
  if (refund.warning) toast.warning(t(refund.warning))
  else if (refund.status === SUCCEEDED) toast.success(t("Đã hoàn tiền"))
  else if (refund.status === PENDING) toast.warning(refund.message ? t(refund.message) : t("Chưa có kết quả từ cổng thanh toán. Đừng hoàn lại lần nữa; hãy kiểm tra lại sau."))
  else toast.error(refund.message ? t(refund.message) : t("Cổng thanh toán từ chối hoàn tiền."))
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
    <Table aria-label={t("Các khoản hoàn tiền")} className="border-t">
      <TableBody>
        {refunds.map((r) => (
          <TableRow key={r.id} className="hover:bg-transparent">
            <TableCell className="pl-4 whitespace-normal">
              <span className="block font-medium">{t("Hoàn tiền: {0}", [reasonLabel(r.reason)])}</span>
              <span className="my-1 block sm:hidden">
                <RefundStatusChip status={r.status} />
              </span>
              <span className="block text-muted-foreground">
                {[
                  formatDateTime(r.createdOn),
                  r.createdByName,
                  r.isManual ? t("Ghi nhận bằng tay") : paymentMethodLabel(r.paymentMethod),
                  r.gatewayRefundId,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              {r.note ? <span className="block text-muted-foreground">{r.note}</span> : null}
              {r.message ? <span className="block text-muted-foreground">{t(r.message)}</span> : null}
              {r.status === PENDING ? (
                <Can permission="orders.refund">
                  <span className="mt-2 flex flex-wrap gap-2">
                    {r.isManual ? null : (
                      <Button variant="outline" size="sm" disabled={check.isPending} onClick={() => check.mutate(r.id)}>
                        <RefreshCwIcon aria-hidden /> {t("Kiểm tra lại")}
                      </Button>
                    )}
                    <Button variant="outline" size="sm" onClick={() => navigate(`refunds/${r.id}`)}>
                      <CheckIcon aria-hidden /> {t("Xác nhận kết quả")}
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

/** "Hoàn tiền": nested dialog over the order detail. */
export function OrderRefundPage() {
  const { id } = useParams()
  // A query of its own, never cached: the form always opens with what is left right now, and stays open while the rest reloads.
  const refunds = useQuery({ queryKey: ["order", id, "refund-form"], queryFn: () => api<OrderRefunds>(`/api/orders/${id}/refunds`), gcTime: 0 })
  if (!refunds.data) return <DialogLoading title={t("Hoàn tiền")} error={refunds.error} />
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
        setRefused(result.message ? t(result.message) : t("Cổng thanh toán từ chối hoàn tiền."))
        setRequestKey(crypto.randomUUID())
      }
    },
  })

  const problem = initial.problem ? t(initial.problem) : !source ? t("Đơn này không còn khoản nào để hoàn.") : undefined

  return (
    <DialogForm
      title={t("Hoàn tiền")}
      description={t("Đơn hàng #{0}", [orderId])}
      onSubmit={(event) => {
        event.preventDefault()
        setRefused(undefined)
        refund.mutate()
      }}
      submitting={refund.isPending}
      submitDisabled={!!problem || !amount || tooMuch || !reason || (needsNote && !note.trim())}
      submitLabel={isManual ? t("Ghi nhận đã hoàn {0}", [money(amount ?? 0)]) : t("Hoàn {0}", [money(amount ?? 0)])}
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
              <AlertTitle>{t("Chưa hoàn được tiền")}</AlertTitle>
              <AlertDescription>{refused}</AlertDescription>
            </Alert>
          ) : null}
          {initial.pendingAmount > 0 ? (
            <Alert>
              <TriangleAlertIcon aria-hidden />
              <AlertDescription>{t("Đang có {0} chờ kết quả hoàn tiền và chưa tính vào số còn lại.", [money(initial.pendingAmount)])}</AlertDescription>
            </Alert>
          ) : null}
          <Field label={t("Khoản thanh toán")} htmlFor="refund-source">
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
                label: t("{0}, còn hoàn được {1}", [paymentMethodLabel(s.paymentMethod), money(s.refundableAmount)]),
              }))}
            />
          </Field>
          <Field
            label={t("Số tiền hoàn")}
            htmlFor="refund-amount"
            required
            error={tooMuch ? t("Nhiều nhất là {0}.", [money(source!.refundableAmount)]) : undefined}
            hint={t("Hoàn một phần hoặc toàn bộ, nhiều nhất là {0}.", [money(source!.refundableAmount)])}
          >
            <NumberInput id="refund-amount" money min={0} value={amount} onValueChange={setAmount} />
          </Field>
          <Field label={t("Lý do")} htmlFor="refund-reason" required>
            <SelectInput id="refund-reason" className="w-full" value={reason} onValueChange={setReason} placeholder={t("Chọn lý do")} options={REASONS} />
          </Field>
          <Field label={t("Ghi chú")} htmlFor="refund-note" required={needsNote} hint={t("Chỉ nhân viên xem được.")}>
            <Textarea id="refund-note" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          {source!.automatic ? (
            <SwitchField
              id="refund-manual"
              label={t("Đã hoàn bên ngoài")}
              description={t("Bật nếu bạn đã trả tiền cho khách bằng cách khác: hệ thống chỉ ghi nhận, không gọi cổng thanh toán.")}
              checked={byHand}
              onCheckedChange={setByHand}
            />
          ) : (
            <Alert>
              <TriangleAlertIcon aria-hidden />
              <AlertDescription>
                {source!.paymentMethod === "PosCash"
                  ? t("Hãy trả tiền mặt cho khách rồi ghi nhận tại đây. Nếu lấy tiền từ két đang mở ca, ghi thêm một khoản chi ở máy tính tiền để số tiền cuối ca khớp.")
                  : t("Phương thức này không hoàn tự động. Hãy trả tiền cho khách trước (tiền mặt, chuyển khoản hoặc trang của cổng thanh toán), rồi ghi nhận tại đây.")}
              </AlertDescription>
            </Alert>
          )}
          {everything ? (
            <SwitchField
              id="refund-status"
              label={t("Chuyển đơn sang Đã hoàn tiền")}
              description={t("Hàng đang giữ cho đơn được trả lại kho, điểm thưởng và thẻ quà tặng đã dùng được trả lại cho khách.")}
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
      if (refund.warning) toast.warning(t(refund.warning))
      else toast.success(t("Đã lưu kết quả hoàn tiền"))
      refresh()
      close()
    },
  })

  const refund = refunds.data?.refunds.find((r) => r.id === Number(refundId))
  if (!refund) return <DialogLoading title={t("Xác nhận kết quả")} error={refunds.error ?? (refunds.data ? new Error(t("Không tìm thấy khoản hoàn này.")) : undefined)} />

  return (
    <DialogForm
      title={t("Xác nhận kết quả")}
      description={t("Khoản hoàn {0} của đơn hàng #{1}", [money(refund.amount), id])}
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
          <AlertDescription>{t("Chỉ xác nhận sau khi đã xem giao dịch trên trang quản lý của cổng thanh toán. Chọn sai có thể khiến khách được hoàn hai lần hoặc không được hoàn.")}</AlertDescription>
        </Alert>
        <Field label={t("Kết quả")} htmlFor="resolve-outcome" required>
          <SelectInput
            id="resolve-outcome"
            className="w-full"
            value={outcome}
            onValueChange={setOutcome}
            placeholder={t("— Chọn —")}
            options={[
              { value: "yes", label: t("Tiền đã được hoàn cho khách") },
              { value: "no", label: t("Tiền chưa được hoàn") },
            ]}
          />
        </Field>
        <Field label={t("Ghi chú")} htmlFor="resolve-note" required hint={t("Ghi bạn đã kiểm tra ở đâu, ví dụ mã giao dịch hoàn tiền.")}>
          <Textarea id="resolve-note" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </DialogForm>
  )
}
