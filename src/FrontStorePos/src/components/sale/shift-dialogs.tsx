import { useEffect, useState, type FormEvent } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { PrinterIcon } from "lucide-react"
import { toast } from "sonner"
import { ErrorAlert, SelectInput } from "@/components/common"
import { NumberInput } from "@/components/number-input"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DialogClose, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { get, post } from "@/lib/api"
import { formatDateTime, formatTime, useMoney } from "@/lib/format"
import { t } from "@/lib/i18n"
import { ApiProblem } from "@/lib/problem"
import { printReceipt, printShiftReport } from "@/lib/printing"
import { cancelTransfer, confirmTransfer } from "@/lib/sale"
import { CURRENT_SHIFT_KEY, type OpenShift, type ShiftReport } from "@/lib/shift"
import { checkForUpdate } from "@/lib/updates"

export type ShiftSale = {
  orderId: number
  createdOn: string
  status: number
  paymentMethod: string
  total: number
  customerName: string
  isWalkIn: boolean
  tendered: number | null
  change: number | null
  printCount: number
}

const PENDING_PAYMENT = 20
const PAID = new Set([30, 40, 50, 60, 70, 100])

export const paymentName = (method: string) => (method === "PosCash" ? t("Cash") : method === "PosVietQr" ? t("VietQR") : method)

function saleStatus(status: number) {
  if (status === PENDING_PAYMENT) return <Badge variant="outline">{t("Awaiting transfer")}</Badge>
  if (status === 80) return <Badge variant="secondary">{t("Canceled")}</Badge>
  if (status === 90) return <Badge variant="secondary">{t("Refunded")}</Badge>
  return null
}

/** Pay-in / pay-out of cash during the shift (reason required). */
export function CashMovementDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const queryClient = useQueryClient()
  const [type, setType] = useState("2")
  const [amount, setAmount] = useState<number | null>(null)
  const [reason, setReason] = useState("")
  useEffect(() => {
    if (open) {
      setType("2")
      setAmount(null)
      setReason("")
    }
  }, [open])
  const save = useMutation({
    mutationFn: () => post("shifts/current/cash-movements", { type: Number(type), amount, reason }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: CURRENT_SHIFT_KEY })
      toast.success(type === "1" ? t("Cash in recorded.") : t("Cash out recorded."))
      onOpenChange(false)
    },
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    save.mutate()
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("Cash in / out")}</DialogTitle>
          <DialogDescription>{t("Money put into or taken out of the drawer outside of sales (float, small purchases, bank deposits).")}</DialogDescription>
        </DialogHeader>
        <form id="cash-movement" onSubmit={submit}>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="mv-type">{t("Type")}</FieldLabel>
              <SelectInput
                id="mv-type"
                value={type}
                onValueChange={setType}
                options={[
                  { value: "1", label: t("Cash in") },
                  { value: "2", label: t("Cash out") },
                ]}
                className="w-full"
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="mv-amount">{t("Amount")}</FieldLabel>
              <NumberInput id="mv-amount" money value={amount} onValueChange={setAmount} required />
            </Field>
            <Field>
              <FieldLabel htmlFor="mv-reason">{t("Reason")}</FieldLabel>
              <Input id="mv-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} required />
            </Field>
            <ErrorAlert error={save.error} />
          </FieldGroup>
        </form>
        <DialogFooter>
          <Button variant="outline" size="lg" onClick={() => onOpenChange(false)}>
            {t("Cancel")}
          </Button>
          <Button type="submit" form="cash-movement" size="lg" disabled={save.isPending || !amount || amount <= 0 || !reason.trim()}>
            {save.isPending && <Spinner data-icon="inline-start" />}
            {t("Record")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Orders of this shift, newest first: reprint, and finish VietQR orders still waiting. */
export function ShiftSalesDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const money = useMoney()
  const queryClient = useQueryClient()
  const sales = useQuery({ queryKey: ["shift", "sales"], queryFn: () => get<ShiftSale[]>("shifts/current/sales"), enabled: open })
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["shift"] })
  const confirm = useMutation({ mutationFn: (orderId: number) => confirmTransfer(orderId, ""), onSuccess: refresh })
  const cancel = useMutation({ mutationFn: (orderId: number) => cancelTransfer(orderId), onSuccess: refresh })
  const [printing, setPrinting] = useState<number | null>(null)

  const reprint = async (orderId: number) => {
    setPrinting(orderId)
    try {
      await printReceipt(orderId, true)
      refresh()
    } finally {
      setPrinting(null)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t("Shift sales")}</DialogTitle>
          <DialogDescription>{t("F10 reprints the receipt of the latest sale.")}</DialogDescription>
        </DialogHeader>
        <ErrorAlert error={sales.error ?? confirm.error ?? cancel.error} />
        <div className="max-h-[60vh] overflow-auto">
          <table className="w-full">
            <thead className="sticky top-0 bg-background text-left text-muted-foreground">
              <tr className="[&>th]:border-b [&>th]:px-2 [&>th]:py-2 [&>th]:font-medium">
                <th>{t("Order")}</th>
                <th>{t("Time")}</th>
                <th>{t("Customer")}</th>
                <th>{t("Payment")}</th>
                <th className="text-right">{t("Total")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {sales.isPending && open && (
                <tr>
                  <td colSpan={6} className="py-6 text-center">
                    <Spinner className="mx-auto" />
                  </td>
                </tr>
              )}
              {sales.data?.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-muted-foreground">
                    {t("No sales in this shift yet.")}
                  </td>
                </tr>
              )}
              {sales.data?.map((s) => (
                <tr key={s.orderId} className="[&>td]:border-b [&>td]:px-2 [&>td]:py-2">
                  <td className="font-medium">#{s.orderId}</td>
                  <td>{formatTime(s.createdOn)}</td>
                  <td className="max-w-40 truncate">{s.customerName}</td>
                  <td>
                    <div className="flex flex-wrap items-center gap-1">
                      {paymentName(s.paymentMethod)} {saleStatus(s.status)}
                    </div>
                  </td>
                  <td className="text-right tabular-nums">{money(s.total)}</td>
                  <td className="text-right">
                    {s.status === PENDING_PAYMENT ? (
                      <div className="flex justify-end gap-1">
                        <Button variant="outline" size="lg" disabled={cancel.isPending || confirm.isPending} onClick={() => cancel.mutate(s.orderId)}>
                          {t("Cancel")}
                        </Button>
                        <Button size="lg" disabled={cancel.isPending || confirm.isPending} onClick={() => confirm.mutate(s.orderId)}>
                          {t("Money received")}
                        </Button>
                      </div>
                    ) : PAID.has(s.status) ? (
                      <Button variant="outline" size="lg" disabled={printing === s.orderId} onClick={() => void reprint(s.orderId)}>
                        {printing === s.orderId ? <Spinner data-icon="inline-start" /> : <PrinterIcon data-icon="inline-start" />}
                        {s.printCount ? t("Reprint ({0})", [s.printCount]) : t("Print")}
                      </Button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>{t("Close")}</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Shift report rows shared by the close dialog and the printout. */
export function ShiftReportList({ report }: { report: ShiftReport }) {
  const money = useMoney()
  const rows: [string, number | null, boolean?][] = [
    [t("Opening cash"), report.openingCash],
    [t("Cash sales"), report.cashSales],
    [t("Cash in"), report.payIns],
    [t("Cash out"), -report.payOuts],
    [t("Expected cash"), report.expectedCash, true],
  ]
  return (
    <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 tabular-nums">
      <dt className="text-muted-foreground">{t("Orders / sales")}</dt>
      <dd className="text-right">
        {report.orderCount} · {money(report.salesTotal)}
      </dd>
      {report.vietQrSales > 0 && (
        <>
          <dt className="text-muted-foreground">{t("VietQR transfer")}</dt>
          <dd className="text-right">{money(report.vietQrSales)}</dd>
        </>
      )}
      {rows.map(([label, value, strong]) => (
        <div key={label} className="contents">
          <dt className={strong ? "font-medium" : "text-muted-foreground"}>{label}</dt>
          <dd className={strong ? "text-right font-medium" : "text-right"}>{money(value)}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Close the shift: count the drawer, explain a difference, print the report. */
export function CloseShiftDialog({ open, shift, onOpenChange }: { open: boolean; shift: OpenShift; onOpenChange: (open: boolean) => void }) {
  const money = useMoney()
  const queryClient = useQueryClient()
  const report = useQuery({ queryKey: ["shift", "report", shift.id], queryFn: () => get<ShiftReport>(`shifts/${shift.id}/report`), enabled: open })
  const [counted, setCounted] = useState<number | null>(null)
  const [note, setNote] = useState("")
  useEffect(() => {
    if (open) {
      setCounted(null)
      setNote("")
    }
  }, [open])
  const close = useMutation({
    mutationFn: () => post<ShiftReport>("shifts/current/close", { countedCash: counted, note: note.trim() || null }),
    onSuccess: async (closed) => {
      await printShiftReport(closed)
      toast.success(t("Shift closed. Difference {0}.", [money(closed.difference ?? 0)]))
      onOpenChange(false)
      await queryClient.invalidateQueries({ queryKey: CURRENT_SHIFT_KEY })
      void checkForUpdate()
    },
  })
  const expected = report.data?.expectedCash ?? null
  const difference = counted != null && expected != null ? counted - expected : null
  const pendingIds = close.error instanceof ApiProblem && close.error.code === "pos-shift-has-pending-payments" ? ((close.error.data.orderIds as number[]) ?? []) : []

  const submit = (event: FormEvent) => {
    event.preventDefault()
    close.mutate()
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !close.isPending && onOpenChange(next)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("Close shift")}</DialogTitle>
          <DialogDescription>{t("Shift opened at {0}. Count the drawer and enter the amount counted.", [formatDateTime(shift.openedOn)])}</DialogDescription>
        </DialogHeader>
        {report.isPending ? <Spinner className="mx-auto" /> : report.data ? <ShiftReportList report={report.data} /> : <ErrorAlert error={report.error} />}
        <form id="close-shift" onSubmit={submit}>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="counted">{t("Cash counted")}</FieldLabel>
              <NumberInput id="counted" money value={counted} onValueChange={setCounted} autoFocus required />
              {difference != null && (
                <FieldDescription className={difference === 0 ? undefined : "text-destructive"}>
                  {difference === 0 ? t("Matches the expected cash.") : difference > 0 ? t("Over by {0}", [money(difference)]) : t("Short by {0}", [money(-difference)])}
                </FieldDescription>
              )}
            </Field>
            <Field>
              <FieldLabel htmlFor="close-note">{t("Note")}</FieldLabel>
              <Textarea id="close-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} required={difference != null && difference !== 0} />
              <FieldDescription>{t("Required when the counted cash differs from the expected cash.")}</FieldDescription>
            </Field>
            <ErrorAlert error={close.error} />
            {pendingIds.length > 0 && <p className="text-muted-foreground">{t("Orders awaiting transfer: {0}. Confirm or cancel them in \"Shift sales\".", [pendingIds.map((id) => `#${id}`).join(", ")])}</p>}
          </FieldGroup>
        </form>
        <DialogFooter>
          <Button variant="outline" size="lg" disabled={close.isPending} onClick={() => onOpenChange(false)}>
            {t("Cancel")}
          </Button>
          <Button type="submit" form="close-shift" size="lg" disabled={close.isPending || counted == null || (difference !== 0 && difference != null && !note.trim())}>
            {close.isPending && <Spinner data-icon="inline-start" />}
            {t("Close shift and print the report")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
