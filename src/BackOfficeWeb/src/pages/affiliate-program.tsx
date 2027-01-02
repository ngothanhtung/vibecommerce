import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { BanIcon, CheckIcon, ListIcon, PencilIcon, RotateCcwIcon } from "lucide-react"
import { useState, type CSSProperties, type ReactNode } from "react"
import { Link, useParams, useSearchParams } from "react-router"
import { Area, AreaChart, CartesianGrid, XAxis } from "recharts"
import { toast } from "sonner"
import { api, fetchGrid } from "@/lib/api"
import { COMMISSION_STATUS, PAYOUT_STATUS, rateSourceLabel, affiliateOptionLabel, statusOptions, useAffiliateOptions, useAffiliateSettings, usePanelGrid, type AffiliateSettings } from "@/lib/affiliates"
import { dialogBody, dialogHeaderBar } from "@/lib/dialog"
import { useUrlFilters, type FilterDef } from "@/lib/filters"
import { formatDate, formatDateTime, useMoney } from "@/lib/format"
import { locale, t } from "@/lib/i18n"
import { ORDER_STATUS } from "@/lib/labels"
import { usePageSize } from "@/lib/ui-store"
import { DataTable, formatSort, parseSort, type SortValue } from "@/components/data-table"
import { EmptyState, ErrorState, Field, PageHeader, Section, SelectInput, SwitchField } from "@/components/common"
import { FilterBar, SearchInput } from "@/components/data-filter"
import { DetailList, DetailRow, DetailSection, SectionMenu } from "@/components/detail-section"
import { DialogLoading, DialogView, useRouteDialog } from "@/components/form-dialog"
import { NumberInput } from "@/components/number-input"
import { RichTextEditor } from "@/components/rich-text-editor"
import { SectionCards } from "@/components/section-cards"
import { StatusChip, StatusDot } from "@/components/status"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

/* Affiliate program pages (Bán hàng > Cộng tác viên): overview, commissions, payouts and settings. Commissions are
   created from the orders of referred customers; they are approved HoldDays after the order is complete, then
   paid out by bank transfer recorded here. */

const count = (value: number) => value.toLocaleString(locale)
const rate = (value: number) => `${value.toLocaleString(locale, { maximumFractionDigits: 2 })}%`
// Store-local calendar days ("2026-12-01"): format them without a time-zone shift.
const dayLabel = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString(locale, { month: "short", day: "numeric" })

/* ---------- Overview ---------- */

type PeriodKpis = { clicks: number; orders: number; sales: number; commission: number; conversionRate: number }
type Dashboard = {
  days: number
  current: PeriodKpis
  previous: PeriodKpis
  series: { day: string; clicks: number; orders: number; sales: number; commission: number }[]
  top: { id: number; name: string; orders: number; sales: number; commission: number }[]
  sources: { source: string; clicks: number }[]
  pendingCommission: number
  availableCommission: number
  inPayoutCommission: number
  paidCommission: number
  activeAffiliates: number
  pendingApplications: number
  openPayouts: number
  openPayoutAmount: number
}

const RANGES = [
  { value: "7", label: t("7 days") },
  { value: "30", label: t("30 days") },
  { value: "90", label: t("90 days") },
]

type Metric = "sales" | "commission" | "clicks" | "orders"

const METRICS: { value: Metric; label: string }[] = [
  { value: "sales", label: t("Sales amount") },
  { value: "commission", label: t("Commission") },
  { value: "clicks", label: t("Visits") },
  { value: "orders", label: t("Orders") },
]

const sourceLabel = (source: string) => (source === "direct" ? t("Direct / unknown") : source)

/** "Affiliates > Overview": what the affiliates brought in the last days, money owed and what needs attention. */
export function AffiliateOverviewPage() {
  const money = useMoney()
  const [params, setParams] = useSearchParams()
  const days = RANGES.some((r) => r.value === params.get("days")) ? Number(params.get("days")) : 30
  const [metric, setMetric] = useState<Metric>("sales")
  const dashboard = useQuery({
    queryKey: ["affiliate-dashboard", days],
    queryFn: () => api<Dashboard>(`/api/affiliates/dashboard?days=${days}`),
    placeholderData: keepPreviousData,
  })
  const d = dashboard.data
  const kpi = (key: keyof PeriodKpis) => (d ? { current: d.current[key], previous: d.previous[key] } : undefined)
  const note = t("Last {0} days vs the {0} days before", [days])
  const metricLabel = METRICS.find((m) => m.value === metric)?.label ?? ""
  const chartConfig = { [metric]: { label: metricLabel, color: "var(--primary)" } } satisfies ChartConfig
  const formatMetric = (value: number) => (metric === "sales" || metric === "commission" ? money(value) : count(value))

  if (dashboard.error) return <ErrorState error={dashboard.error} />

  return (
    <div className="@container/main grid gap-6">
      <PageHeader
        title={t("Affiliate overview")}
        description={t("Visits through affiliate links, referred orders and commissions (canceled commissions excluded).")}
        actions={
          <ToggleGroup
            multiple={false}
            variant="outline"
            value={[String(days)]}
            onValueChange={(value) => {
              const next = new URLSearchParams(params)
              if (!value[0] || value[0] === "30") next.delete("days")
              else next.set("days", value[0])
              setParams(next)
            }}
          >
            {RANGES.map((r) => (
              <ToggleGroupItem key={r.value} value={r.value}>
                {r.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        }
      />

      <SectionCards
        periodDays={days}
        cards={[
          { label: t("Visits"), kpi: kpi("clicks"), format: count, note },
          { label: t("Referred orders"), kpi: kpi("orders"), format: count, note: d ? t("Conversion rate {0}", [rate(d.current.conversionRate)]) : note },
          { label: t("Sales amount"), kpi: kpi("sales"), format: money, note: t("Goods the commission is based on (after discounts, without shipping)") },
          { label: t("Commission"), kpi: kpi("commission"), format: money, note },
        ]}
      />

      <Card className="@container/card">
        <CardHeader>
          <CardTitle>{t("By day")}</CardTitle>
          <CardDescription>{d ? t("{0}: {1}", [metricLabel, formatMetric(d.series.reduce((sum, x) => sum + x[metric], 0))]) : <Skeleton className="h-4 w-48" />}</CardDescription>
          <CardAction>
            <SelectInput size="sm" className="w-40" aria-label={t("Metric")} value={metric} onValueChange={(value) => setMetric(value as Metric)} options={METRICS} />
          </CardAction>
        </CardHeader>
        <CardContent className="px-2 pt-4 sm:px-6 sm:pt-6">
          {d ? (
            <ChartContainer config={chartConfig} className="aspect-auto h-[250px] w-full">
              <AreaChart data={d.series}>
                <defs>
                  <linearGradient id="fillAffiliateMetric" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={`var(--color-${metric})`} stopOpacity={0.8} />
                    <stop offset="95%" stopColor={`var(--color-${metric})`} stopOpacity={0.1} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} minTickGap={32} tickFormatter={(value) => dayLabel(String(value))} />
                <ChartTooltip
                  cursor={false}
                  content={
                    <ChartTooltipContent
                      labelFormatter={(value) => dayLabel(String(value))}
                      formatter={(value) => (
                        <>
                          <div className="size-2.5 shrink-0 rounded-[2px] bg-(--color-bg)" style={{ "--color-bg": `var(--color-${metric})` } as CSSProperties} />
                          <div className="flex flex-1 items-center justify-between gap-4 leading-none">
                            <span className="text-muted-foreground">{metricLabel}</span>
                            <span className="font-mono font-medium text-foreground tabular-nums">{formatMetric(Number(value))}</span>
                          </div>
                        </>
                      )}
                      indicator="dot"
                    />
                  }
                />
                <Area dataKey={metric} type="monotone" fill="url(#fillAffiliateMetric)" stroke={`var(--color-${metric})`} />
              </AreaChart>
            </ChartContainer>
          ) : (
            <Skeleton className="h-[250px] w-full" />
          )}
        </CardContent>
      </Card>

      <div className="grid items-start gap-6 xl:grid-cols-2">
        <DetailSection title={t("Commission")} description={t("All time, by status.")}>
          <DetailList>
            <DetailRow label={t("Pending approval")} hint={t("Orders not complete yet or still inside the return window.")}>
              <Link className="tabular-nums hover:underline" to="/affiliate-commissions?status=10">{d ? money(d.pendingCommission) : "…"}</Link>
            </DetailRow>
            <DetailRow label={t("Approved, not paid out")}>
              <Link className="tabular-nums hover:underline" to="/affiliate-commissions?status=20">{d ? money(d.availableCommission) : "…"}</Link>
            </DetailRow>
            <DetailRow label={t("In a payout request")}>
              <span className="tabular-nums">{d ? money(d.inPayoutCommission) : "…"}</span>
            </DetailRow>
            <DetailRow label={t("Paid out")}>
              <Link className="tabular-nums hover:underline" to="/affiliate-commissions?status=30">{d ? money(d.paidCommission) : "…"}</Link>
            </DetailRow>
          </DetailList>
        </DetailSection>

        <DetailSection title={t("Needs attention")}>
          <DetailList>
            <DetailRow label={t("Applications waiting for approval")}>
              <Link className="tabular-nums hover:underline" to="/affiliates?status=10">{d ? count(d.pendingApplications) : "…"}</Link>
            </DetailRow>
            <DetailRow label={t("Open payout requests")} hint={d && d.openPayouts ? money(d.openPayoutAmount) : undefined}>
              <Link className="tabular-nums hover:underline" to="/affiliate-payouts?status=10,20">{d ? count(d.openPayouts) : "…"}</Link>
            </DetailRow>
            <DetailRow label={t("Active affiliates")}>
              <Link className="tabular-nums hover:underline" to="/affiliates?status=20">{d ? count(d.activeAffiliates) : "…"}</Link>
            </DetailRow>
          </DetailList>
        </DetailSection>

        <Section title={t("Top affiliates")} description={t("By commission over the last {0} days.", [days])}>
          {d && d.top.length === 0 ? (
            <EmptyState title={t("No referred orders yet")} />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("Affiliates")}</TableHead>
                  <TableHead className="text-right">{t("Order count")}</TableHead>
                  <TableHead className="text-right">{t("Sales amount")}</TableHead>
                  <TableHead className="text-right">{t("Commission")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(d?.top ?? []).map((a) => (
                  <TableRow key={a.id}>
                    <TableCell>
                      <Link className="font-medium hover:underline" to={`/affiliates/${a.id}`}>
                        {a.name}
                      </Link>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{count(a.orders)}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(a.sales)}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(a.commission)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Section>

        <Section title={t("Traffic sources")} description={t("Where visitors opened affiliate links (referring site or utm_source).")}>
          {d && d.sources.length === 0 ? (
            <EmptyState title={t("No visits yet")} />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("Source")}</TableHead>
                  <TableHead className="text-right">{t("Visits")}</TableHead>
                  <TableHead className="text-right">%</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(d?.sources ?? []).map((s) => (
                  <TableRow key={s.source}>
                    <TableCell>{sourceLabel(s.source)}</TableCell>
                    <TableCell className="text-right tabular-nums">{count(s.clicks)}</TableCell>
                    <TableCell className="text-right tabular-nums text-muted-foreground">
                      {d && d.current.clicks ? rate((s.clicks * 100) / d.current.clicks) : "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Section>
      </div>
    </div>
  )
}

/* ---------- Dialogs ---------- */

/** A required (or optional) text, then an action. No <form>: it may open inside a dialog's form. */
export function NoteDialog({
  open,
  onOpenChange,
  title,
  description,
  label,
  confirmLabel,
  required = true,
  destructive,
  onConfirm,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: string
  label: string
  confirmLabel: string
  required?: boolean
  destructive?: boolean
  onConfirm: (note: string) => Promise<unknown>
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {/* Mounted while open only, so every opening starts empty. */}
        <NoteForm title={title} description={description} label={label} confirmLabel={confirmLabel} required={required} destructive={destructive} onConfirm={onConfirm} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function NoteForm({
  title,
  description,
  label,
  confirmLabel,
  required,
  destructive,
  onConfirm,
  onClose,
}: {
  title: string
  description?: string
  label: string
  confirmLabel: string
  required: boolean
  destructive?: boolean
  onConfirm: (note: string) => Promise<unknown>
  onClose: () => void
}) {
  const [note, setNote] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    if (required && !note.trim()) return setError(t("Enter {0}.", [label.toLowerCase()]))
    setBusy(true)
    try {
      await onConfirm(note.trim())
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <DialogHeader className={dialogHeaderBar}>
        <DialogTitle>{title}</DialogTitle>
        {description ? <DialogDescription>{description}</DialogDescription> : null}
      </DialogHeader>
      <div className={`${dialogBody} grid gap-4`}>
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        <Field label={label} htmlFor="note-dialog-text" required={required}>
          <Textarea id="note-dialog-text" autoFocus rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          {t("Cancel")}
        </Button>
        <Button type="button" variant={destructive ? "destructive" : "default"} disabled={busy} onClick={submit}>
          {busy ? t("Saving…") : confirmLabel}
        </Button>
      </DialogFooter>
    </>
  )
}

/* ---------- Commissions ---------- */

type CommissionRow = {
  id: number
  /** 0 commission of the order, 1 adjustment after the payout. */
  kind: number
  orderId: number
  orderedOn: string
  orderStatus: string
  affiliateId: number
  affiliateName: string
  customerId: number
  customerName: string
  baseAmount: number
  rate: number
  amount: number
  status: number
  eligibleOn: string | null
  approvedOn: string | null
  payoutId: number | null
  isRejectedByStore: boolean
  isAmountAdjusted: boolean
  note: string | null
}

/** Every query that shows commissions or balances. */
function invalidateAffiliateMoney(queryClient: ReturnType<typeof useQueryClient>) {
  for (const key of ["affiliate-commissions", "affiliate-payouts", "affiliate-payout", "affiliate", "affiliates", "affiliate-dashboard", "affiliate-orders", "order"]) {
    queryClient.invalidateQueries({ queryKey: [key] })
  }
}

/** Commissions grid with the row actions (approve now, cancel, restore, adjust); used by the page, the affiliate and the payout dialogs. */
export function CommissionTable({
  search,
  page,
  onPageChange,
  sort,
  onSortChange,
  hideAffiliate,
  empty,
}: {
  search: Record<string, unknown>
  page: number
  onPageChange: (page: number) => void
  sort: SortValue
  onSortChange: (sort: SortValue | undefined) => void
  hideAffiliate?: boolean
  empty: ReactNode
}) {
  const money = useMoney()
  const pageSize = usePageSize()
  const queryClient = useQueryClient()
  const [rejecting, setRejecting] = useState<CommissionRow | null>(null)
  const [adjusting, setAdjusting] = useState<CommissionRow | null>(null)
  const [viewing, setViewing] = useState<CommissionRow | null>(null)
  const query = useQuery({
    queryKey: ["affiliate-commissions", page, pageSize, search, sort],
    queryFn: () => fetchGrid<CommissionRow>("/api/affiliate-commissions/grid", { page, pageSize, search, sort }),
    placeholderData: keepPreviousData,
  })
  const action = useMutation({
    mutationFn: ({ id, verb }: { id: number; verb: "approve" | "restore" }) => api(`/api/affiliate-commissions/${id}/${verb}`, { method: "POST" }),
    onSuccess: (_, { verb }) => {
      toast.success(verb === "approve" ? t("Commission approved") : t("Commission restored"))
      invalidateAffiliateMoney(queryClient)
    },
  })

  if (query.error) return <ErrorState error={query.error} />
  return (
    <>
      <DataTable
        caption={t("Commission")}
        rows={query.data?.items}
        isLoading={query.isLoading}
        getRowKey={(r) => r.id}
        page={page}
        pageCount={query.data?.numberOfPages ?? 1}
        total={query.data?.totalRecord}
        onPageChange={onPageChange}
        sort={sort}
        onSortChange={onSortChange}
        empty={empty}
        columns={[
          {
            key: "order",
            sortKey: "OrderId",
            header: t("Orders"),
            cell: (r) => (
              <span className="grid">
                <Link className="font-medium hover:underline" to={`/orders/${r.orderId}`}>
                  #{r.orderId}
                </Link>
                <span className="text-muted-foreground" title={formatDateTime(r.orderedOn)}>
                  {formatDate(r.orderedOn)} · {ORDER_STATUS[r.orderStatus]?.label ?? r.orderStatus}
                </span>
              </span>
            ),
          },
          ...(hideAffiliate
            ? []
            : [
                {
                  key: "affiliate",
                  sortKey: "Affiliate.Address.ContactName",
                  header: t("Affiliates"),
                  cell: (r: CommissionRow) => (
                    <Link className="hover:underline" to={`/affiliates/${r.affiliateId}`}>
                      {r.affiliateName}
                    </Link>
                  ),
                },
              ]),
          {
            key: "customer",
            header: t("Customers"),
            cell: (r) => (
              <Link className="hover:underline" to={`/customers/${r.customerId}`}>
                {r.customerName}
              </Link>
            ),
          },
          { key: "base", sortKey: "BaseAmount", header: t("Goods"), className: "text-right tabular-nums", cell: (r) => money(r.baseAmount) },
          {
            key: "amount",
            sortKey: "Amount",
            header: t("Commission"),
            className: "text-right tabular-nums",
            cell: (r) => (
              <span className="grid">
                <span className={r.amount < 0 ? "font-medium text-destructive" : "font-medium"}>{money(r.amount)}</span>
                <span className="text-muted-foreground">
                  {r.kind === 1 ? (r.amount < 0 ? t("Taken back after payout") : t("Added after payout")) : r.isAmountAdjusted ? t("adjusted") : rate(r.rate)}
                </span>
              </span>
            ),
          },
          {
            key: "status",
            sortKey: "Status",
            header: t("Status"),
            cell: (r) => (
              <span className="grid">
                <StatusDot tone={COMMISSION_STATUS[r.status]?.tone ?? "grey"}>{COMMISSION_STATUS[r.status]?.label ?? r.status}</StatusDot>
                {r.status === 10 && r.eligibleOn ? <span className="text-muted-foreground">{t("Approved automatically on {0}", [formatDate(r.eligibleOn)])}</span> : null}
                {r.status === 10 && !r.eligibleOn ? <span className="text-muted-foreground">{t("Waiting for the order to complete")}</span> : null}
                {r.payoutId ? (
                  <Link className="text-muted-foreground hover:underline" to={`/affiliate-payouts/${r.payoutId}`}>
                    {t("Payout #{0}", [r.payoutId])}
                  </Link>
                ) : null}
                {r.note ? <span className="max-w-64 truncate text-muted-foreground" title={r.note}>{r.note}</span> : null}
              </span>
            ),
          },
          {
            key: "actions",
            header: <span className="sr-only">{t("Actions")}</span>,
            className: "w-10",
            cell: (r) => (
              <SectionMenu label={t("Commission of order #{0}", [r.orderId])}>
                <DropdownMenuItem onClick={() => setViewing(r)}>
                  <ListIcon aria-hidden /> {t("View details")}
                </DropdownMenuItem>
                {r.status === 10 ? (
                  <DropdownMenuItem onClick={() => action.mutate({ id: r.id, verb: "approve" })}>
                    <CheckIcon aria-hidden /> {t("Approve now")}
                  </DropdownMenuItem>
                ) : null}
                {r.kind === 0 && (r.status === 10 || r.status === 20) ? (
                  <DropdownMenuItem onClick={() => setAdjusting(r)}>
                    <PencilIcon aria-hidden /> {t("Adjust amount")}
                  </DropdownMenuItem>
                ) : null}
                {r.isRejectedByStore ? (
                  <DropdownMenuItem onClick={() => action.mutate({ id: r.id, verb: "restore" })}>
                    <RotateCcwIcon aria-hidden /> {t("Restore")}
                  </DropdownMenuItem>
                ) : null}
                {r.status !== 30 && r.status !== 40 ? (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onClick={() => setRejecting(r)}>
                      <BanIcon aria-hidden /> {r.kind === 1 ? t("Waive this") : t("Cancel commission")}
                    </DropdownMenuItem>
                  </>
                ) : null}
              </SectionMenu>
            ),
          },
        ]}
      />
      <CommissionDetailDialog row={viewing} onClose={() => setViewing(null)} />
      <NoteDialog
        open={rejecting !== null}
        onOpenChange={(open) => !open && setRejecting(null)}
        title={rejecting?.kind === 1 ? t("Waive the adjustment of order #{0}?", [rejecting.orderId]) : t("Cancel the commission of order #{0}?", [rejecting?.orderId ?? ""])}
        description={
          rejecting?.kind === 1
            ? t("It will not be netted in the next payout, and later order changes will not adjust it again; use “Restore” to recompute.")
            : t("The commission no longer counts, even if the order goes on; use “Restore” to count it again. If it is part of a payout request, the request amount is recalculated.")
        }
        label={t("Reason (shown to the affiliate)")}
        confirmLabel={rejecting?.kind === 1 ? t("Waive this") : t("Cancel commission")}
        destructive
        onConfirm={async (note) => {
          await api(`/api/affiliate-commissions/${rejecting?.id}/reject`, { method: "POST", json: { note } })
          toast.success(rejecting?.kind === 1 ? t("Adjustment waived") : t("Commission canceled"))
          invalidateAffiliateMoney(queryClient)
        }}
      />
      <Dialog open={adjusting !== null} onOpenChange={(open) => !open && setAdjusting(null)}>
        <DialogContent className="sm:max-w-lg">
          {adjusting ? <AdjustCommissionForm row={adjusting} onClose={() => setAdjusting(null)} /> : null}
        </DialogContent>
      </Dialog>
    </>
  )
}

type CommissionLine = {
  orderItemId: number
  productId: number
  productName: string | null
  quantity: number
  baseAmount: number
  rate: number
  amount: number
  rateSource: number
  rateSourceName: string | null
}

type CommissionDetail = { commission: CommissionRow; items: CommissionLine[]; related: CommissionRow[] }

/** One commission: its order lines with the percent of each (and where it came from), and the adjustments of the order. */
function CommissionDetailDialog({ row, onClose }: { row: CommissionRow | null; onClose: () => void }) {
  const money = useMoney()
  const detail = useQuery({
    queryKey: ["affiliate-commission", row?.id],
    queryFn: () => api<CommissionDetail>(`/api/affiliate-commissions/${row?.id}`),
    enabled: row !== null,
  })
  const data = detail.data
  return (
    <Dialog open={row !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100svh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-3xl">
        <DialogHeader className={dialogHeaderBar}>
          <DialogTitle>{t("Commission of order #{0}", [row?.orderId ?? ""])}</DialogTitle>
          <DialogDescription>{row ? `${row.affiliateName} · ${row.customerName}` : null}</DialogDescription>
        </DialogHeader>
        <div className={`${dialogBody} grid content-start gap-4`}>
          {detail.error ? <ErrorState error={detail.error} /> : null}
          {!data ? (
            <Skeleton className="h-40" />
          ) : (
            <>
              <DetailSection title={t("By product")} description={t("Rates are fixed when the order is placed; returns only lower the amounts.")}>
                {data.items.length ? (
                  <Table aria-label={t("By product")}>
                    <TableHeader>
                      <TableRow className="bg-muted/50 hover:bg-muted/50">
                        <TableHead className="pl-4">{t("Products")}</TableHead>
                        <TableHead className="text-right">{t("Qty")}</TableHead>
                        <TableHead className="text-right">{t("Goods")}</TableHead>
                        <TableHead>{t("Rate")}</TableHead>
                        <TableHead className="pr-4 text-right">{t("Commission")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.items.map((item) => (
                        <TableRow key={item.orderItemId}>
                          <TableCell className="pl-4">
                            <Link className="font-medium hover:underline" to={`/products/${item.productId}`}>
                              {item.productName ?? `#${item.productId}`}
                            </Link>
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{count(item.quantity)}</TableCell>
                          <TableCell className="text-right tabular-nums">{money(item.baseAmount)}</TableCell>
                          <TableCell>
                            <span className="grid">
                              <span className="tabular-nums">{rate(item.rate)}</span>
                              <span className="text-muted-foreground">{rateSourceLabel(item.rateSource, item.rateSourceName)}</span>
                            </span>
                          </TableCell>
                          <TableCell className="pr-4 text-right font-medium tabular-nums">{money(item.amount)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                ) : (
                  <DetailList>
                    <DetailRow label={t("Rate")}>{data.commission.kind === 1 ? t("Adjustment after payout") : rate(data.commission.rate)}</DetailRow>
                  </DetailList>
                )}
                <DetailList>
                  <DetailRow label={t("Goods total")}>{money(data.commission.baseAmount)}</DetailRow>
                  <DetailRow label={t("Commission")} hint={data.commission.isAmountAdjusted ? t("Amount set by the store") : undefined}>
                    <span className="font-medium">{money(data.commission.amount)}</span>
                  </DetailRow>
                </DetailList>
              </DetailSection>
              {data.related.length ? (
                <DetailSection title={t("Other rows of the order")}>
                  <DetailList>
                    {data.related.map((other) => (
                      <DetailRow
                        key={other.id}
                        label={other.kind === 1 ? (other.amount < 0 ? t("Taken back after payout") : t("Added after payout")) : t("Commission")}
                        hint={formatDate(other.orderedOn)}
                      >
                        <span className="flex items-center justify-end gap-3">
                          <StatusDot tone={COMMISSION_STATUS[other.status]?.tone ?? "grey"}>{COMMISSION_STATUS[other.status]?.label ?? other.status}</StatusDot>
                          <span className={other.amount < 0 ? "font-medium text-destructive tabular-nums" : "font-medium tabular-nums"}>{money(other.amount)}</span>
                        </span>
                      </DetailRow>
                    ))}
                  </DetailList>
                </DetailSection>
              ) : null}
            </>
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {t("Close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function AdjustCommissionForm({ row, onClose }: { row: CommissionRow; onClose: () => void }) {
  const money = useMoney()
  const queryClient = useQueryClient()
  const [amount, setAmount] = useState<number | null>(row.amount)
  const [note, setNote] = useState("")
  const [error, setError] = useState<string | null>(null)
  const save = useMutation({
    mutationFn: () => api(`/api/affiliate-commissions/${row.id}/adjust`, { method: "POST", json: { amount, note } }),
    meta: { silent: true },
    onSuccess: () => {
      toast.success(t("Commission adjusted"))
      invalidateAffiliateMoney(queryClient)
      onClose()
    },
    onError: (e) => setError(e instanceof Error ? e.message : String(e)),
  })
  const submit = () => {
    if (!amount || amount <= 0) return setError(t("Enter a commission greater than 0."))
    if (!note.trim()) return setError(t("Enter the reason for the adjustment."))
    save.mutate()
  }
  return (
    <>
      <DialogHeader className={dialogHeaderBar}>
        <DialogTitle>{t("Adjust the commission of order #{0}", [row.orderId])}</DialogTitle>
        <DialogDescription>
          {t("By rate: {0} × {1} = {2}. An adjusted amount stays fixed even if the order changes.", [money(row.baseAmount), rate(row.rate), money((row.baseAmount * row.rate) / 100)])}
        </DialogDescription>
      </DialogHeader>
      <div className={`${dialogBody} grid gap-4`}>
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        <Field label={t("Commission")} htmlFor="adjust-amount" required>
          <NumberInput id="adjust-amount" autoFocus money min={0} value={amount} onValueChange={setAmount} />
        </Field>
        <Field label={t("Reason (shown to the affiliate)")} htmlFor="adjust-note" required>
          <Textarea id="adjust-note" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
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

const COMMISSION_FILTERS: FilterDef[] = [
  { key: "status", field: "Statuses", label: t("Status"), type: "multi", numeric: true, options: statusOptions(COMMISSION_STATUS) },
  { key: "created", field: "Created", label: t("Order date"), type: "date" },
]

/** Search params helper of the list pages: unset defaults are removed, page 1 is implied. */
function useListParams() {
  const [params, setParams] = useSearchParams()
  const update = (next: Record<string, string | number | undefined>) => {
    const merged = new URLSearchParams(params)
    for (const [key, value] of Object.entries(next)) {
      if (value === undefined || value === "" || (key === "page" && value === 1)) merged.delete(key)
      else merged.set(key, String(value))
    }
    setParams(merged)
  }
  return { params, setParams, update }
}

/** "Affiliates > Commission": one line per referred order. */
export function AffiliateCommissionListPage() {
  const { params, setParams, update } = useListParams()
  const page = Number(params.get("page") ?? 1)
  const q = params.get("q") ?? ""
  const affiliate = params.get("affiliate") ?? ""
  const sort = parseSort(params.get("sort"), { predicate: "CreatedOn", reverse: true })
  const filters = useUrlFilters(COMMISSION_FILTERS)
  const affiliates = useAffiliateOptions()
  const search = { Search: q || undefined, AffiliateId: affiliate ? Number(affiliate) : undefined, ...filters.search }
  const filtered = q !== "" || affiliate !== "" || Object.keys(filters.values).length > 0

  return (
    <>
      <PageHeader
        title={t("Commission")}
        description={t("Every order of a referred customer creates a commission. It is approved automatically once the order is complete and the return window has passed; canceled or refunded orders cancel it.")}
      />
      <div className="mb-4">
        <FilterBar defs={COMMISSION_FILTERS} filters={filters}>
          <SearchInput label={t("Search by order number")} placeholder={t("Order number")} value={q} onChange={(value) => update({ q: value, page: 1 })} />
          <SelectInput
            aria-label={t("Affiliates")}
            className="w-56"
            value={affiliate}
            onValueChange={(value) => update({ affiliate: value, page: 1 })}
            clearLabel={t("All affiliates")}
            options={(affiliates.data ?? []).map((a) => ({ value: a.id, label: affiliateOptionLabel(a) }))}
          />
        </FilterBar>
      </div>
      <CommissionTable
        search={search}
        page={page}
        onPageChange={(next) => update({ page: next })}
        sort={sort}
        onSortChange={(next) => update({ sort: formatSort(next), page: 1 })}
        empty={
          <EmptyState
            title={filtered ? t("No commissions match the filters") : t("No commissions yet")}
            description={filtered ? undefined : t("Commissions appear when customers referred by affiliates place orders.")}
            action={
              filtered ? (
                <Button variant="outline" onClick={() => setParams(new URLSearchParams())}>
                  {t("Clear filters")}
                </Button>
              ) : undefined
            }
          />
        }
      />
    </>
  )
}

/* ---------- Payouts ---------- */

type PayoutRow = {
  id: number
  affiliateId: number
  affiliateName: string
  amount: number
  status: number
  bankName: string | null
  accountNumber: string | null
  accountHolder: string | null
  transactionReference: string | null
  note: string | null
  createdByStore: boolean
  commissionCount: number
  createdOn: string
  paidOn: string | null
}

const PAYOUT_FILTERS: FilterDef[] = [
  { key: "status", field: "Statuses", label: t("Status"), type: "multi", numeric: true, options: statusOptions(PAYOUT_STATUS) },
  { key: "created", field: "Created", label: t("Created"), type: "date" },
]

/** Payouts grid; rows open the payout dialog. */
export function PayoutTable({
  search,
  page,
  onPageChange,
  sort,
  onSortChange,
  hideAffiliate,
  empty,
}: {
  search: Record<string, unknown>
  page: number
  onPageChange: (page: number) => void
  sort: SortValue
  onSortChange: (sort: SortValue | undefined) => void
  hideAffiliate?: boolean
  empty: ReactNode
}) {
  const money = useMoney()
  const pageSize = usePageSize()
  const query = useQuery({
    queryKey: ["affiliate-payouts", page, pageSize, search, sort],
    queryFn: () => fetchGrid<PayoutRow>("/api/affiliate-payouts/grid", { page, pageSize, search, sort }),
    placeholderData: keepPreviousData,
  })
  if (query.error) return <ErrorState error={query.error} />
  return (
    <DataTable
      caption={t("Payouts")}
      rows={query.data?.items}
      isLoading={query.isLoading}
      getRowKey={(r) => r.id}
      page={page}
      pageCount={query.data?.numberOfPages ?? 1}
      total={query.data?.totalRecord}
      onPageChange={onPageChange}
      sort={sort}
      onSortChange={onSortChange}
      rowHref={(r) => `/affiliate-payouts/${r.id}`}
      empty={empty}
      columns={[
        {
          key: "id",
          sortKey: "Id",
          header: t("Request"),
          cell: (r) => (
            <span className="grid">
              <Link className="font-medium hover:underline" to={`/affiliate-payouts/${r.id}`}>
                #{r.id}
              </Link>
              <span className="text-muted-foreground" title={formatDateTime(r.createdOn)}>
                {formatDate(r.createdOn)} · {r.createdByStore ? t("created by the store") : t("requested by the affiliate")}
              </span>
            </span>
          ),
        },
        ...(hideAffiliate
          ? []
          : [
              {
                key: "affiliate",
                sortKey: "Affiliate.Address.ContactName",
                header: t("Affiliates"),
                cell: (r: PayoutRow) => r.affiliateName,
              },
            ]),
        {
          key: "bank",
          header: t("Payee account"),
          cell: (r) => (
            <span className="grid">
              <span>{r.bankName ?? "—"}</span>
              <span className="font-mono text-muted-foreground">
                {r.accountNumber} {r.accountHolder ? `· ${r.accountHolder}` : ""}
              </span>
            </span>
          ),
        },
        { key: "count", header: t("Order count"), className: "text-right tabular-nums", cell: (r) => count(r.commissionCount) },
        { key: "amount", sortKey: "Amount", header: t("Amount"), className: "text-right tabular-nums font-medium", cell: (r) => money(r.amount) },
        {
          key: "status",
          sortKey: "Status",
          header: t("Status"),
          cell: (r) => (
            <span className="grid">
              <StatusDot tone={PAYOUT_STATUS[r.status]?.tone ?? "grey"}>{PAYOUT_STATUS[r.status]?.label ?? r.status}</StatusDot>
              {r.paidOn ? <span className="text-muted-foreground">{formatDate(r.paidOn)}</span> : null}
            </span>
          ),
        },
      ]}
    />
  )
}

/** "Affiliates > Payouts": payout requests of the affiliates and payouts created by the store. */
export function AffiliatePayoutListPage() {
  const { params, setParams, update } = useListParams()
  const page = Number(params.get("page") ?? 1)
  const q = params.get("q") ?? ""
  const sort = parseSort(params.get("sort"), { predicate: "CreatedOn", reverse: true })
  const filters = useUrlFilters(PAYOUT_FILTERS)
  const search = { Search: q || undefined, ...filters.search }
  const filtered = q !== "" || Object.keys(filters.values).length > 0
  return (
    <>
      <PageHeader
        title={t("Commission payouts")}
        description={t("Affiliates request their approved commissions once they reach the minimum; the store transfers the money and records it here. You can also create a request for an affiliate from their profile.")}
      />
      <div className="mb-4">
        <FilterBar defs={PAYOUT_FILTERS} filters={filters}>
          <SearchInput label={t("Search payouts")} placeholder={t("Payout number, affiliate name…")} value={q} onChange={(value) => update({ q: value, page: 1 })} />
        </FilterBar>
      </div>
      <PayoutTable
        search={search}
        page={page}
        onPageChange={(next) => update({ page: next })}
        sort={sort}
        onSortChange={(next) => update({ sort: formatSort(next), page: 1 })}
        empty={
          <EmptyState
            title={filtered ? t("No requests match the filters") : t("No payout requests yet")}
            action={
              filtered ? (
                <Button variant="outline" onClick={() => setParams(new URLSearchParams())}>
                  {t("Clear filters")}
                </Button>
              ) : undefined
            }
          />
        }
      />
    </>
  )
}

/** Route dialog "/affiliate-payouts/:id": bank details, the commissions it pays and the actions. */
export function AffiliatePayoutPage() {
  const { id } = useParams()
  const money = useMoney()
  const queryClient = useQueryClient()
  const { close } = useRouteDialog()
  const grid = usePanelGrid({ predicate: "OrderId", reverse: true })
  const [paying, setPaying] = useState(false)
  const [rejecting, setRejecting] = useState(false)
  const payout = useQuery({ queryKey: ["affiliate-payout", id], queryFn: () => api<PayoutRow>(`/api/affiliate-payouts/${id}`) })
  const processing = useMutation({
    mutationFn: () => api(`/api/affiliate-payouts/${id}/processing`, { method: "POST" }),
    onSuccess: () => {
      toast.success(t("Marked as transfer in progress"))
      invalidateAffiliateMoney(queryClient)
    },
  })

  const p = payout.data
  if (!p) return <DialogLoading title={t("Payout request")} error={payout.error} />
  const open = p.status === 10 || p.status === 20

  return (
    <DialogView
      title={
        <span className="flex flex-wrap items-center gap-3">
          {t("Payout request #{0}", [p.id])}
          <StatusChip tone={PAYOUT_STATUS[p.status]?.tone ?? "grey"}>{PAYOUT_STATUS[p.status]?.label ?? p.status}</StatusChip>
        </span>
      }
      description={t("Created {0}", [formatDateTime(p.createdOn)])}
      actions={
        open ? (
          <>
            <Button type="button" variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setRejecting(true)}>
              {t("Reject")}
            </Button>
            {p.status === 10 ? (
              <Button type="button" variant="outline" disabled={processing.isPending} onClick={() => processing.mutate()}>
                {t("Transfer in progress")}
              </Button>
            ) : null}
            <Button type="button" onClick={() => setPaying(true)}>
              {t("Transferred")}
            </Button>
          </>
        ) : undefined
      }
    >
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <DetailSection title={t("Transfer")}>
          <DetailList>
            <DetailRow label={t("Affiliates")}>
              <Link className="font-medium hover:underline" to={`/affiliates/${p.affiliateId}`}>
                {p.affiliateName}
              </Link>
            </DetailRow>
            <DetailRow label={t("Amount")}>
              <span className="font-medium tabular-nums">{money(p.amount)}</span>
            </DetailRow>
            <DetailRow label={t("Bank")}>{p.bankName}</DetailRow>
            <DetailRow label={t("Account number")}>
              <span className="font-mono">{p.accountNumber}</span>
            </DetailRow>
            <DetailRow label={t("Account holder")}>{p.accountHolder}</DetailRow>
          </DetailList>
        </DetailSection>
        <DetailSection title={t("Handling")}>
          <DetailList>
            <DetailRow label={t("Created by")}>{p.createdByStore ? t("Store") : t("Affiliates")}</DetailRow>
            <DetailRow label={t("Transfer date")}>{p.paidOn ? formatDateTime(p.paidOn) : null}</DetailRow>
            <DetailRow label={t("Transaction reference")}>{p.transactionReference}</DetailRow>
            <DetailRow label={t("Note")}>{p.note}</DetailRow>
          </DetailList>
        </DetailSection>
      </div>
      <div className="mt-4">
        <Section title={t("Commissions in this request")} description={open ? t("Canceling a commission removes it from the request and recalculates the amount.") : undefined}>
          <CommissionTable
            search={{ PayoutId: p.id }}
            hideAffiliate
            page={grid.page}
            onPageChange={grid.setPage}
            sort={grid.sort}
            onSortChange={grid.setSort}
            empty={<EmptyState title={t("No commissions left")} />}
          />
        </Section>
      </div>
      <Dialog open={paying} onOpenChange={setPaying}>
        <DialogContent className="sm:max-w-lg">{paying ? <PayoutPaidForm payout={p} onClose={() => setPaying(false)} /> : null}</DialogContent>
      </Dialog>
      <NoteDialog
        open={rejecting}
        onOpenChange={setRejecting}
        title={t("Decline payout request #{0}?", [p.id])}
        description={t("The commissions go back to approved and the affiliate can request them again. The affiliate gets an email with the reason.")}
        label={t("Reason (shown to the affiliate)")}
        confirmLabel={t("Reject")}
        destructive
        onConfirm={async (note) => {
          await api(`/api/affiliate-payouts/${p.id}/reject`, { method: "POST", json: { note } })
          toast.success(t("Payout request declined"))
          invalidateAffiliateMoney(queryClient)
          close()
        }}
      />
    </DialogView>
  )
}

function PayoutPaidForm({ payout, onClose }: { payout: PayoutRow; onClose: () => void }) {
  const money = useMoney()
  const queryClient = useQueryClient()
  const [reference, setReference] = useState("")
  const [note, setNote] = useState("")
  const save = useMutation({
    mutationFn: () => api(`/api/affiliate-payouts/${payout.id}/paid`, { method: "POST", json: { transactionReference: reference, note } }),
    onSuccess: () => {
      toast.success(t("Payout recorded"))
      invalidateAffiliateMoney(queryClient)
      onClose()
    },
  })
  return (
    <>
      <DialogHeader className={dialogHeaderBar}>
        <DialogTitle>{t("Record the transfer")}</DialogTitle>
        <DialogDescription>
          {t("{0} to {1} · {2} · {3}. The commissions become paid and the affiliate gets an email.", [money(payout.amount), payout.accountHolder ?? "", payout.bankName ?? "", payout.accountNumber ?? ""])}
        </DialogDescription>
      </DialogHeader>
      <div className={`${dialogBody} grid gap-4`}>
        <Field label={t("Transaction reference")} htmlFor="paid-reference" hint={t("The reference on the bank statement, shown to the affiliate.")}>
          <Input id="paid-reference" autoFocus maxLength={450} value={reference} onChange={(e) => setReference(e.target.value)} />
        </Field>
        <Field label={t("Note")} htmlFor="paid-note">
          <Textarea id="paid-note" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          {t("Cancel")}
        </Button>
        <Button type="button" disabled={save.isPending} onClick={() => save.mutate()}>
          {save.isPending ? t("Saving…") : t("Transferred")}
        </Button>
      </DialogFooter>
    </>
  )
}

/* ---------- Settings ---------- */

/** "Affiliates > Settings". */
export function AffiliateSettingsPage() {
  const queryClient = useQueryClient()
  const money = useMoney()
  const settings = useAffiliateSettings()
  const [form, setForm] = useState<AffiliateSettings | null>(null)
  const [loaded, setLoaded] = useState<AffiliateSettings | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  // Loaded or saved settings replace the form (adjusting state while rendering, as React recommends).
  if (settings.data && settings.data !== loaded) {
    setLoaded(settings.data)
    setForm({ ...settings.data, terms: settings.data.terms ?? "" })
  }

  const save = useMutation({
    mutationFn: (value: AffiliateSettings) => api("/api/affiliates/settings", { method: "PUT", json: value }),
    meta: { silent: true },
    onSuccess: () => {
      setError(null)
      toast.success(t("Affiliate settings saved"))
      queryClient.invalidateQueries({ queryKey: ["affiliate-settings"] })
    },
    onError: (e) => setError(e instanceof Error ? e.message : String(e)),
  })

  if (settings.error) return <ErrorState error={settings.error} />
  if (!form || !settings.data) return <Skeleton className="h-96" />

  const set = <K extends keyof AffiliateSettings>(key: K, value: AffiliateSettings[K]) => setForm((f) => (f ? { ...f, [key]: value } : f))
  const dirty = JSON.stringify(form) !== JSON.stringify({ ...settings.data, terms: settings.data.terms ?? "" })
  const example = 1_000_000

  return (
    <>
      <PageHeader
        title={t("Affiliate settings")}
        description={t("Registered customers apply from their account page, share their links and earn a commission on the orders of the customers they bring.")}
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
        <Section title={t("Program")}>
          <SwitchField
            id="af-enabled"
            label={t("Open the affiliate program")}
            description={t("Off: customers cannot apply; links of active affiliates still count.")}
            checked={form.enabled}
            onCheckedChange={(value) => set("enabled", value)}
          />
          <SwitchField
            id="af-auto"
            label={t("Approve applications automatically")}
            description={t("On: applicants become affiliates right away. Off: an administrator approves them.")}
            checked={form.autoApprove}
            onCheckedChange={(value) => set("autoApprove", value)}
          />
        </Section>

        <Section
          title={t("Commission")}
          description={t("Example: an order with {0} of goods (after discounts, without shipping) earns {1}.", [money(example), money((example * form.defaultCommissionRate) / 100)])}
        >
          <Field label={t("Default commission rate (%)")} htmlFor="af-rate" hint={t("Used when the affiliate has no own rate or tier; products with a commission rule use the rule.")}>
            <NumberInput id="af-rate" decimals={2} min={0} max={100} value={form.defaultCommissionRate} onValueChange={(value) => set("defaultCommissionRate", value ?? 0)} />
          </Field>
          <Field label={t("Attribution window (days)")} htmlFor="af-window" hint={t("A customer counts for the affiliate for this many days after the latest link they followed. 0 = forever.")}>
            <NumberInput id="af-window" decimals={0} min={0} value={form.attributionDays} onValueChange={(value) => set("attributionDays", value ?? 0)} />
          </Field>
          <SwitchField
            id="af-first"
            label={t("First order only")}
            description={t("On: only the first order of each customer earns a commission. Off: every order inside the window.")}
            checked={form.firstOrderOnly}
            onCheckedChange={(value) => set("firstOrderOnly", value)}
          />
          <Field label={t("Holding period (days)")} htmlFor="af-hold" hint={t("Commissions are approved this many days after the order is complete, so returns can be taken off.")}>
            <NumberInput id="af-hold" decimals={0} min={0} value={form.holdDays} onValueChange={(value) => set("holdDays", value ?? 0)} />
          </Field>
          <Field label={t("Minimum payout")} htmlFor="af-min" hint={t("Affiliates can request a payout once their approved commissions reach this amount.")}>
            <NumberInput id="af-min" money min={0} value={form.minimumPayout} onValueChange={(value) => set("minimumPayout", value ?? 0)} />
          </Field>
          <SwitchField
            id="af-clawback"
            label={t("Claw back paid commissions")}
            description={t("On: when an order whose commission was paid is canceled, refunded or returned, the difference is deducted from the next payout.")}
            checked={form.clawbackAfterPayout}
            onCheckedChange={(value) => set("clawbackAfterPayout", value)}
          />
        </Section>

        <Section
          title={t("Affiliate tiers")}
          description={t("Affiliates move up or down tiers by their approved sales.")}
          actions={
            <Button variant="outline" size="sm" render={<Link to="/affiliate-tiers" />} nativeButton={false}>
              {t("Manage tiers")}
            </Button>
          }
        >
          <Field label={t("Tier sales period (days)")} htmlFor="af-tier-days" hint={t("Counts approved sales over this many recent days. 0 = all time.")}>
            <NumberInput id="af-tier-days" decimals={0} min={0} value={form.tierPeriodDays} onValueChange={(value) => set("tierPeriodDays", value ?? 0)} />
          </Field>
        </Section>

        <Section title={t("Terms")} description={t("Applicants must accept the terms. Leave empty to skip.")} className="xl:col-span-2">
          <Field label={t("Program terms")} htmlFor="af-terms">
            <RichTextEditor id="af-terms" mediaSource="affiliates" minHeight="12rem" value={form.terms} onChange={(value) => set("terms", value)} />
          </Field>
        </Section>
      </div>
    </>
  )
}

