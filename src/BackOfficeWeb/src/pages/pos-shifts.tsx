import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { LockIcon } from "lucide-react"
import { useState } from "react"
import { Link, useParams, useSearchParams } from "react-router"
import { toast } from "sonner"
import { api, fetchGrid } from "@/lib/api"
import { formatDateTime, useMoney } from "@/lib/format"
import { useUrlFilters, type FilterDef } from "@/lib/filters"
import { usePageSize } from "@/lib/ui-store"
import { t } from "@/lib/i18n"
import { useCan } from "@/lib/session"
import { DataTable, useUrlSort } from "@/components/data-table"
import { EmptyState, ErrorState, Field, PageHeader, Section } from "@/components/common"
import { DetailList, DetailRow } from "@/components/detail-section"
import { FilterBar } from "@/components/data-filter"
import { DialogForm, DialogLoading, DialogView, useRouteDialog } from "@/components/form-dialog"
import { NumberInput } from "@/components/number-input"
import { StatusChip, StatusDot } from "@/components/status"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Textarea } from "@/components/ui/textarea"

/*
  Shifts of the cash registers (api/pos-shifts). A shift holds the cash of the drawer from opening to closing: expected
  cash = opening cash + cash sales + pay-ins − pay-outs, computed by the server; the difference is counted − expected.
  A manager (pos.manage) can close a shift a cashier left open, so the register can open a new one.
*/

const OPEN = 1

type ShiftRow = {
  id: number
  registerId: number
  registerCode: string
  registerName: string
  cashierId: number
  cashierName: string
  status: number
  openedOn: string
  closedOn: string | null
  openingCash: number
  expectedCash: number | null
  countedCash: number | null
  difference: number | null
  closedByName: string | null
}

type PaymentTotal = { method: string; count: number; amount: number }

type Movement = { id: number; type: number; amount: number; reason: string | null; userId: number; userName: string | null; createdOn: string }

type ShiftReport = {
  id: number
  status: number
  registerId: number
  registerCode: string
  registerName: string
  cashierId: number
  cashierName: string
  openedOn: string
  closedOn: string | null
  closedById: number | null
  closedByName: string | null
  openingCash: number
  orderCount: number
  salesTotal: number
  discountTotal: number
  cashSales: number
  vietQrSales: number
  payments: PaymentTotal[]
  payIns: number
  payOuts: number
  drawerOpenedCount: number
  movements: Movement[]
  expectedCash: number
  countedCash: number | null
  difference: number | null
  closeNote: string | null
  pendingTransferOrderIds: number[]
}

type Option = { id: number; name: string }

const loadOptions = () => api<{ registers: Option[]; cashiers: Option[] }>("/api/pos-shifts/options")
const asOptions = (items: Option[]) => items.map((x) => ({ value: String(x.id), label: x.name }))

const SHIFT_FILTERS: FilterDef[] = [
  { key: "register", field: "Register", label: t("Registers"), type: "multi", load: async () => asOptions((await loadOptions()).registers) },
  { key: "cashier", field: "Cashier", label: t("Cashier"), type: "multi", load: async () => asOptions((await loadOptions()).cashiers) },
  { key: "opened", field: "Opened", label: t("Opened on"), type: "date" },
  {
    key: "status",
    field: "Status",
    label: t("Status"),
    type: "multi",
    options: [
      { value: "open", label: t("Still open") },
      { value: "closed", label: t("Closed") },
    ],
  },
  {
    key: "difference",
    field: "Difference",
    label: t("Difference"),
    type: "multi",
    options: [
      { value: "yes", label: t("Has a difference") },
      { value: "short", label: t("Cash short") },
      { value: "over", label: t("Cash over") },
    ],
  },
]

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  PosCash: t("Cash"),
  PosVietQr: t("VietQR transfer"),
}

const MOVEMENT_LABELS: Record<number, string> = {
  1: t("Pay-in"),
  2: t("Pay-out"),
  3: t("Drawer opened"),
}

function ShiftStatus({ status, chip }: { status: number; chip?: boolean }) {
  const Tag = chip ? StatusChip : StatusDot
  return status === OPEN ? <Tag tone="blue">{t("Still open")}</Tag> : <Tag tone="grey">{t("Closed")}</Tag>
}

/** Signed difference: "−50.000 ₫" (short) / "+20.000 ₫" (over) / "0 ₫". */
function Difference({ value }: { value: number | null }) {
  const money = useMoney()
  if (value === null) return <>—</>
  if (value === 0) return <>{money(0)}</>
  return <span className={value < 0 ? "text-destructive" : undefined}>{value < 0 ? `−${money(-value)}` : `+${money(value)}`}</span>
}

/** "/pos-shifts": shifts of every register, newest first. */
export function PosShiftListPage() {
  const [params, setParams] = useSearchParams()
  const page = Number(params.get("page") ?? 1)
  const filters = useUrlFilters(SHIFT_FILTERS)
  const [sort, setSort] = useUrlSort({ predicate: "OpenedOn", reverse: true })
  const pageSize = usePageSize()
  const money = useMoney()

  const query = useQuery({
    queryKey: ["pos-shifts", page, pageSize, sort, filters.search],
    queryFn: () => fetchGrid<ShiftRow>("/api/pos-shifts/grid", { page, pageSize, search: filters.search, sort }),
    placeholderData: keepPreviousData,
  })

  const setPage = (next: number) => {
    const merged = new URLSearchParams(params)
    if (next === 1) merged.delete("page")
    else merged.set("page", String(next))
    setParams(merged)
  }

  return (
    <>
      <PageHeader
        title={t("Shifts")}
        description={t("Shifts of the cash registers: opening cash, expected cash, cash counted at closing and the difference.")}
      />
      <div className="mb-4">
        <FilterBar defs={SHIFT_FILTERS} filters={filters} />
      </div>
      {query.error ? (
        <ErrorState error={query.error} />
      ) : (
        <DataTable
          caption={t("Shift list")}
          sort={sort}
          onSortChange={setSort}
          rows={query.data?.items}
          isLoading={query.isLoading}
          getRowKey={(r) => r.id}
          rowHref={(r) => `/pos-shifts/${r.id}`}
          page={page}
          pageCount={query.data?.numberOfPages ?? 1}
          total={query.data?.totalRecord}
          onPageChange={setPage}
          empty={<EmptyState title={t("No shifts yet")} description={t("Shifts are opened in the POS app at the register.")} />}
          columns={[
            {
              key: "register",
              sortKey: "Register.Code",
              header: t("Registers"),
              cell: (r) => (
                <div className="grid">
                  <Link to={`/pos-shifts/${r.id}`} className="font-medium hover:text-primary hover:underline">
                    {r.registerName}
                  </Link>
                  <span className="font-mono text-xs text-muted-foreground">{r.registerCode}</span>
                </div>
              ),
            },
            { key: "cashier", sortKey: "Cashier.FullName", header: t("Cashier"), cell: (r) => r.cashierName },
            { key: "opened", sortKey: "OpenedOn", header: t("Opened"), className: "text-muted-foreground", cell: (r) => formatDateTime(r.openedOn) },
            {
              key: "closed",
              sortKey: "ClosedOn",
              header: t("Close shift"),
              className: "text-muted-foreground",
              cell: (r) => (r.closedOn ? formatDateTime(r.closedOn) : "—"),
            },
            { key: "status", sortKey: "Status", header: t("Status"), cell: (r) => <ShiftStatus status={r.status} /> },
            { key: "expected", sortKey: "ExpectedCash", header: t("Expected cash"), className: "text-right tabular-nums", cell: (r) => money(r.expectedCash) },
            { key: "counted", sortKey: "CountedCash", header: t("Counted cash"), className: "text-right tabular-nums", cell: (r) => money(r.countedCash) },
            {
              key: "difference",
              sortKey: "Difference",
              header: t("Difference"),
              className: "text-right tabular-nums",
              cell: (r) => <Difference value={r.difference} />,
            },
          ]}
        />
      )}
    </>
  )
}

function useShiftReport() {
  const { id } = useParams()
  return useQuery({ queryKey: ["pos-shift", id], queryFn: () => api<ShiftReport>(`/api/pos-shifts/${id}`) })
}

/** Route dialog "/pos-shifts/:id": the shift report; an open shift can be closed by a manager. */
export function PosShiftReportPage() {
  const report = useShiftReport()
  const canManage = useCan()("pos.manage")
  const money = useMoney()
  if (!report.data) return <DialogLoading title={t("Shift report")} error={report.error} />
  const r = report.data
  const isOpen = r.status === OPEN

  return (
    <DialogView
      title={t("Shift #{0} · {1}", [r.id, r.registerCode])}
      description={t("{0} · opened {1}", [r.cashierName, formatDateTime(r.openedOn)])}
      actions={
        isOpen && canManage ? (
          <Button render={<Link to="close" />}>
            <LockIcon aria-hidden /> {t("Close shift for cashier")}
          </Button>
        ) : undefined
      }
    >
      {r.pendingTransferOrderIds.length > 0 ? (
        <Alert>
          <AlertTitle>{t("Transfers still waiting for payment")}</AlertTitle>
          <AlertDescription>
            {t("Confirm or cancel these orders at the register before closing the shift:")}{" "}
            {r.pendingTransferOrderIds.map((id, index) => (
              <span key={id}>
                {index > 0 ? ", " : ""}
                <Link to={`/orders/${id}`} className="underline">
                  #{id}
                </Link>
              </span>
            ))}
          </AlertDescription>
        </Alert>
      ) : null}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="grid content-start gap-4">
          <Section title={t("Shifts")} actions={<ShiftStatus status={r.status} chip />}>
            <DetailList>
              <DetailRow label={t("Registers")}>
                {r.registerName} <span className="font-mono text-muted-foreground">({r.registerCode})</span>
              </DetailRow>
              <DetailRow label={t("Cashier")}>{r.cashierName}</DetailRow>
              <DetailRow label={t("Opened")}>{formatDateTime(r.openedOn)}</DetailRow>
              <DetailRow label={t("Close shift")}>{r.closedOn ? formatDateTime(r.closedOn) : "—"}</DetailRow>
              {r.closedByName && r.closedById !== r.cashierId ? <DetailRow label={t("Closed by")}>{r.closedByName}</DetailRow> : null}
            </DetailList>
          </Section>
          <Section title={t("Sales")}>
            <DetailList>
              <DetailRow label={t("Order count")}>{r.orderCount}</DetailRow>
              <DetailRow label={t("Revenue")}>{money(r.salesTotal)}</DetailRow>
              <DetailRow label={t("Discount")}>{money(r.discountTotal)}</DetailRow>
              {r.payments.map((p) => (
                <DetailRow key={p.method} label={PAYMENT_METHOD_LABELS[p.method] ?? p.method} hint={t("{0} payments", [p.count])}>
                  {money(p.amount)}
                </DetailRow>
              ))}
            </DetailList>
          </Section>
        </div>
        <Section title={t("Cash in the drawer")}>
          <DetailList>
            <DetailRow label={t("Opening cash")}>{money(r.openingCash)}</DetailRow>
            <DetailRow label={t("Cash sales")}>{money(r.cashSales)}</DetailRow>
            <DetailRow label={t("Pay-in")}>{money(r.payIns)}</DetailRow>
            <DetailRow label={t("Pay-out")}>{money(r.payOuts)}</DetailRow>
            <DetailRow label={isOpen ? t("Expected cash so far") : t("Expected cash")}>{money(r.expectedCash)}</DetailRow>
            <DetailRow label={t("Counted cash")}>{money(r.countedCash)}</DetailRow>
            <DetailRow label={t("Difference")}>
              <Difference value={r.difference} />
            </DetailRow>
            {r.closeNote ? <DetailRow label={t("Note")}>{r.closeNote}</DetailRow> : null}
          </DetailList>
        </Section>
      </div>
      <Section title={t("Pay-ins and pay-outs")} description={r.drawerOpenedCount > 0 ? t("Drawer opened without a sale: {0} times", [r.drawerOpenedCount]) : undefined}>
        {r.movements.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("No pay-ins or pay-outs.")}</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("Time")}</TableHead>
                <TableHead>{t("Type")}</TableHead>
                <TableHead>{t("Reason")}</TableHead>
                <TableHead>{t("Recorded by")}</TableHead>
                <TableHead className="text-right">{t("Amount")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {r.movements.map((m) => (
                <TableRow key={m.id}>
                  <TableCell className="text-muted-foreground">{formatDateTime(m.createdOn)}</TableCell>
                  <TableCell>{MOVEMENT_LABELS[m.type] ?? m.type}</TableCell>
                  <TableCell className="whitespace-normal">{m.reason || "—"}</TableCell>
                  <TableCell>{m.userName}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {m.type === 2 ? `−${money(m.amount)}` : m.type === 1 ? `+${money(m.amount)}` : "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Section>
    </DialogView>
  )
}

/** Nested route dialog "/pos-shifts/:id/close": a manager closes a forgotten shift with the counted cash. */
export function PosShiftClosePage() {
  const report = useShiftReport()
  const { close } = useRouteDialog()
  const queryClient = useQueryClient()
  const money = useMoney()
  const [counted, setCounted] = useState<number | null>(null)
  const [note, setNote] = useState("")

  const save = useMutation({
    mutationFn: () => api<ShiftReport>(`/api/pos-shifts/${report.data?.id}/close`, { method: "POST", json: { countedCash: counted ?? 0, note } }),
    onSuccess: () => {
      toast.success(t("Shift closed"))
      queryClient.invalidateQueries({ queryKey: ["pos-shifts"] })
      queryClient.invalidateQueries({ queryKey: ["pos-shift"] })
      queryClient.invalidateQueries({ queryKey: ["pos-registers"] })
      close()
    },
  })

  if (!report.data) return <DialogLoading title={t("Close shift for cashier")} error={report.error} />
  const r = report.data
  const difference = counted === null ? null : counted - r.expectedCash

  return (
    <DialogForm
      title={t("Close shift for cashier")}
      description={t("Shift #{0} of {1} on register {2}", [r.id, r.cashierName, r.registerCode])}
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate()
      }}
      submitting={save.isPending}
      submitLabel={t("Close shift")}
      submitDisabled={counted === null || r.status !== OPEN || (difference !== 0 && !note.trim())}
    >
      <Section title={t("Cash in the drawer")} description={t("Count the cash in the register's drawer and enter the amount.")}>
        <Field label={t("Expected cash")}>
          <span className="text-sm tabular-nums">{money(r.expectedCash)}</span>
        </Field>
        <Field label={t("Counted cash")} htmlFor="shift-counted" required>
          <NumberInput id="shift-counted" money value={counted} onValueChange={setCounted} />
        </Field>
        <Field label={t("Difference")}>
          <span className="text-sm tabular-nums">
            <Difference value={difference} />
          </span>
        </Field>
        <Field
          label={t("Note")}
          htmlFor="shift-note"
          required={difference !== null && difference !== 0}
          hint={t("Required when the counted cash differs from the expected cash.")}
        >
          <Textarea id="shift-note" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </Section>
    </DialogForm>
  )
}
