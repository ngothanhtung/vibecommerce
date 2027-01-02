import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { BanIcon, CheckIcon, ClipboardCheckIcon, PlusIcon, SearchIcon, SendIcon, XIcon } from "lucide-react"
import { useState } from "react"
import { Link, useParams, useSearchParams } from "react-router"
import { toast } from "sonner"
import { api, fetchGrid } from "@/lib/api"
import { formatDateTime, useMoney } from "@/lib/format"
import { t } from "@/lib/i18n"
import { useUrlFilters, type FilterDef } from "@/lib/filters"
import { usePageSize } from "@/lib/ui-store"
import { Can } from "@/lib/session"
import { DataTable, formatSort, parseSort } from "@/components/data-table"
import { EmptyState, ErrorState, Field, PageHeader, Section, SelectInput } from "@/components/common"
import { FilterBar, SearchInput } from "@/components/data-filter"
import { ConfirmAction } from "@/components/confirm"
import { DialogForm, DialogLoading, DialogView, useRouteDialog } from "@/components/form-dialog"
import { DetailList, DetailRow, DetailSection } from "@/components/detail-section"
import { NumberInput } from "@/components/number-input"
import { StatusChip, StatusDot } from "@/components/status"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { FieldContent, FieldDescription, FieldLabel, FieldTitle, Field as UiField } from "@/components/ui/field"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Textarea } from "@/components/ui/textarea"
import { COUNT_STATUS, StockProductPicker, qty, signed, useWarehouses, warehouseFilterOptions, type PickedProduct } from "./shared"

type CountRow = {
  id: number
  number: string
  warehouseName: string
  status: number
  itemCount: number
  countedCount: number
  shortQuantity: number
  overQuantity: number
  createdBy: string | null
  createdOn: string
  completedOn: string | null
}

type CountItem = {
  id: number
  productId: number
  productName: string
  sku: string | null
  systemQuantity: number
  countedQuantity: number | null
  difference: number | null
  currentQuantity: number
  unitCost: number | null
  differenceValue: number | null
  note: string | null
}

type CountDetail = {
  id: number
  number: string
  warehouseId: number
  warehouseName: string
  status: number
  note: string | null
  createdBy: string | null
  createdOn: string
  completedBy: string | null
  completedOn: string | null
  items: CountItem[]
  canEdit: boolean
  canApprove: boolean
  approveBlockedReason: string | null
  canSeeCost: boolean
}

const FILTERS: FilterDef[] = [
  { key: "status", field: "Status", label: t("Status"), type: "multi", numeric: true, options: Object.entries(COUNT_STATUS).map(([value, s]) => ({ value, label: s.label })) },
  { key: "warehouse", field: "Warehouse", label: t("Inventory"), type: "multi", numeric: true, load: warehouseFilterOptions },
  { key: "created", field: "Created", label: t("Created"), type: "date" },
]

export function StockCountListPage() {
  const [params, setParams] = useSearchParams()
  const page = Number(params.get("page") ?? 1)
  const q = params.get("q") ?? ""
  const sort = parseSort(params.get("sort"), { predicate: "CreatedOn", reverse: true })
  const filters = useUrlFilters(FILTERS)
  const search = { Search: q || undefined, ...filters.search }
  const pageSize = usePageSize()
  const query = useQuery({
    queryKey: ["stock-counts", page, pageSize, search, sort],
    queryFn: () => fetchGrid<CountRow>("/api/stock-counts/grid", { page, pageSize, search, sort }),
    placeholderData: keepPreviousData,
  })
  const update = (next: Record<string, string | number | undefined>) => {
    const merged = new URLSearchParams(params)
    for (const [key, value] of Object.entries(next)) {
      if (value === undefined || value === "" || (key === "page" && value === 1)) merged.delete(key)
      else merged.set(key, String(value))
    }
    setParams(merged)
  }
  const filtered = q !== "" || Object.keys(filters.values).length > 0

  return (
    <>
      <PageHeader
        title={t("Stock counts")}
        description={t("The book quantities are frozen when the count starts; enter what you counted, then approve: the differences are posted to the stock ledger (type Count) at average cost.")}
        actions={
          <Can permission="inventory.manage">
            <Button render={<Link to="/stock-counts/new" />} nativeButton={false}>
              <PlusIcon aria-hidden /> {t("New stock count")}
            </Button>
          </Can>
        }
      />
      <div className="mb-4">
        <FilterBar defs={FILTERS} filters={filters}>
          <SearchInput label={t("Search stock counts")} placeholder={t("Number, note…")} value={q} onChange={(value) => update({ q: value, page: 1 })} />
        </FilterBar>
      </div>
      {query.error ? (
        <ErrorState error={query.error} />
      ) : (
        <DataTable
          caption={t("Stock counts")}
          rows={query.data?.items}
          isLoading={query.isLoading}
          getRowKey={(r) => r.id}
          page={page}
          pageCount={query.data?.numberOfPages ?? 1}
          total={query.data?.totalRecord}
          onPageChange={(next) => update({ page: next })}
          sort={sort}
          onSortChange={(next) => update({ sort: formatSort(next), page: 1 })}
          rowHref={(r) => `/stock-counts/${r.id}`}
          empty={<EmptyState title={filtered ? t("No stock counts match the filters") : t("No stock counts yet")} />}
          columns={[
            {
              key: "number",
              sortKey: "Number",
              header: t("Number"),
              cell: (r) => (
                <Link to={`/stock-counts/${r.id}`} className="font-medium hover:underline">
                  {r.number}
                </Link>
              ),
            },
            { key: "warehouse", sortKey: "Warehouse.Name", header: t("Inventory"), cell: (r) => r.warehouseName },
            { key: "progress", header: t("Counted"), className: "text-right tabular-nums", cell: (r) => `${qty(r.countedCount)} / ${qty(r.itemCount)}` },
            {
              key: "short",
              header: t("Short"),
              className: "text-right tabular-nums",
              cell: (r) => (r.shortQuantity ? <span className="text-destructive">{signed(-r.shortQuantity)}</span> : <span className="text-muted-foreground">—</span>),
            },
            {
              key: "over",
              header: t("Over"),
              className: "text-right tabular-nums",
              cell: (r) => (r.overQuantity ? signed(r.overQuantity) : <span className="text-muted-foreground">—</span>),
            },
            { key: "status", sortKey: "Status", header: t("Status"), cell: (r) => <StatusDot tone={COUNT_STATUS[r.status]?.tone ?? "grey"}>{COUNT_STATUS[r.status]?.label ?? r.status}</StatusDot> },
            { key: "created", sortKey: "CreatedOn", header: t("Created"), cell: (r) => formatDateTime(r.createdOn) },
            { key: "by", sortKey: "CreatedBy.FullName", header: t("Created by"), className: "text-muted-foreground", cell: (r) => r.createdBy ?? "—" },
          ]}
        />
      )}
    </>
  )
}

/* =====================================================================
 * New count
 * ===================================================================== */

export function StockCountCreatePage() {
  const { replacePath } = useRouteDialog()
  const queryClient = useQueryClient()
  const warehouses = useWarehouses()
  const [warehouseId, setWarehouseId] = useState<number | null>(null)
  const [scope, setScope] = useState<"all" | "pick">("all")
  const [products, setProducts] = useState<PickedProduct[]>([])
  const [note, setNote] = useState("")
  const [picking, setPicking] = useState(false)
  const create = useMutation({
    mutationFn: () =>
      api<{ id: number }>("/api/stock-counts", { method: "POST", json: { warehouseId, note, productIds: scope === "pick" ? products.map((p) => p.productId) : [] } }),
    onSuccess: ({ id }) => {
      toast.success(t("Stock count created"))
      queryClient.invalidateQueries({ queryKey: ["stock-counts"] })
      replacePath(`/stock-counts/${id}`)
    },
  })
  return (
    <DialogForm
      title={t("New stock count")}
      description={t("Book quantities are frozen when the count is created. Each warehouse has at most one open count.")}
      onSubmit={(event) => {
        event.preventDefault()
        create.mutate()
      }}
      submitting={create.isPending}
      submitDisabled={!warehouseId || (scope === "pick" && !products.length)}
      submitLabel={t("Start the count")}
    >
      <Section title={t("Stock count")}>
        <Field label={t("Inventory")} htmlFor="count-warehouse" required>
          <SelectInput
            id="count-warehouse"
            className="w-full"
            placeholder={t("Choose warehouse")}
            value={warehouseId ?? ""}
            onValueChange={(v) => {
              setWarehouseId(v ? Number(v) : null)
              setProducts([])
            }}
            options={(warehouses.data ?? []).filter((w) => w.isActive).map((w) => ({ value: w.id, label: w.name }))}
          />
        </Field>
        <Field label={t("Scope")}>
          <RadioGroup aria-label={t("Scope of the count")} value={scope} onValueChange={(v) => setScope(v as "all" | "pick")}>
            {[
              { value: "all", title: t("Whole warehouse"), description: t("Every product stocked in the warehouse.") },
              { value: "pick", title: t("Some products"), description: t("Cycle count: only the products you pick.") },
            ].map((o) => (
              <FieldLabel key={o.value} htmlFor={`count-scope-${o.value}`}>
                <UiField orientation="horizontal">
                  <RadioGroupItem value={o.value} id={`count-scope-${o.value}`} />
                  <FieldContent>
                    <FieldTitle>{o.title}</FieldTitle>
                    <FieldDescription>{o.description}</FieldDescription>
                  </FieldContent>
                </UiField>
              </FieldLabel>
            ))}
          </RadioGroup>
        </Field>
        {scope === "pick" ? (
          <Field label={t("Products")}>
            <div className="grid gap-2">
              {products.map((p) => (
                <div key={p.productId} className="flex items-center justify-between gap-2 rounded-md border px-3 py-1.5 text-sm">
                  <span>
                    {p.name} {p.sku ? <span className="text-muted-foreground">· {p.sku}</span> : null}
                  </span>
                  <Button type="button" variant="ghost" size="icon-sm" aria-label={t("Remove {0}", [p.name])} onClick={() => setProducts(products.filter((x) => x.productId !== p.productId))}>
                    <XIcon aria-hidden />
                  </Button>
                </div>
              ))}
              <Button type="button" variant="outline" className="w-fit" disabled={!warehouseId} onClick={() => setPicking(true)}>
                <PlusIcon aria-hidden /> {t("Choose products")}
              </Button>
            </div>
          </Field>
        ) : null}
        <Field label={t("Note")} htmlFor="count-note">
          <Textarea id="count-note" rows={2} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </Section>
      {warehouseId ? (
        <StockProductPicker
          open={picking}
          onOpenChange={setPicking}
          warehouseId={warehouseId}
          source="stock"
          exclude={products.map((p) => p.productId)}
          onConfirm={(picked) => {
            setProducts([...products, ...picked])
            setPicking(false)
          }}
        />
      ) : null}
    </DialogForm>
  )
}

/* =====================================================================
 * Count sheet
 * ===================================================================== */

export function StockCountPage() {
  const { id } = useParams()
  const query = useQuery({ queryKey: ["stock-count", id], queryFn: () => api<CountDetail>(`/api/stock-counts/${id}`) })
  if (!query.data) return <DialogLoading title={t("Stock counts")} error={query.error} />
  return query.data.canEdit ? <CountSheet key={query.dataUpdatedAt} count={query.data} /> : <CountView count={query.data} />
}

type Line = { id: number; countedQuantity: number | null; note: string }

function useRefreshCounts(id: number) {
  const queryClient = useQueryClient()
  return () => {
    queryClient.invalidateQueries({ queryKey: ["stock-counts"] })
    queryClient.invalidateQueries({ queryKey: ["stock-count", String(id)] })
    queryClient.invalidateQueries({ queryKey: ["stocks"] })
    queryClient.invalidateQueries({ queryKey: ["stock-ledger"] })
  }
}

function CountSheet({ count }: { count: CountDetail }) {
  const money = useMoney()
  const refresh = useRefreshCounts(count.id)
  const { close } = useRouteDialog()
  const initial = () => count.items.map((i): Line => ({ id: i.id, countedQuantity: i.countedQuantity, note: i.note ?? "" }))
  const [lines, setLines] = useState<Line[]>(initial)
  const [note, setNote] = useState(count.note ?? "")
  const [term, setTerm] = useState("")
  const [onlyOpen, setOnlyOpen] = useState(false)
  const setLine = (id: number, patch: Partial<Line>) => setLines((all) => all.map((l) => (l.id === id ? { ...l, ...patch } : l)))
  const line = (id: number) => lines.find((l) => l.id === id)!
  const dirty = JSON.stringify(lines) !== JSON.stringify(initial()) || note !== (count.note ?? "")

  const save = useMutation({
    mutationFn: (submit: boolean) => api(`/api/stock-counts/${count.id}`, { method: "PUT", json: { note, items: lines, submit } }).then(() => submit),
    onSuccess: (submit) => {
      toast.success(submit ? t("Count submitted for approval") : t("Counts saved"))
      refresh()
    },
  })
  const approve = useMutation({
    mutationFn: () => api(`/api/stock-counts/${count.id}/approve`, { method: "POST" }),
    onSuccess: () => {
      toast.success(t("Count approved; differences posted to the ledger"))
      refresh()
    },
  })
  const cancel = useMutation({
    mutationFn: () => api(`/api/stock-counts/${count.id}/cancel`, { method: "POST" }),
    onSuccess: () => {
      toast.success(t("Stock count canceled"))
      refresh()
      close()
    },
  })

  const needle = term.trim().toLowerCase()
  const shown = count.items.filter(
    (i) => (!needle || i.productName.toLowerCase().includes(needle) || (i.sku ?? "").toLowerCase().includes(needle)) && (!onlyOpen || line(i.id).countedQuantity === null)
  )
  const counted = lines.filter((l) => l.countedQuantity !== null).length
  const diffOf = (i: CountItem) => {
    const c = line(i.id).countedQuantity
    return c === null ? null : c - i.systemQuantity
  }
  const totalDiff = count.items.reduce((sum, i) => sum + (diffOf(i) ?? 0), 0)
  const totalValue = count.items.reduce((sum, i) => sum + (diffOf(i) ?? 0) * (i.unitCost ?? 0), 0)
  const status = COUNT_STATUS[count.status]

  return (
    <DialogForm
      title={
        <span className="flex flex-wrap items-center gap-2">
          {t("Stock count {0} · {1}", [count.number, count.warehouseName])} <StatusChip tone={status.tone}>{status.label}</StatusChip>
        </span>
      }
      description={t("Book quantities frozen at {0}. Counted {1}/{2} products; empty lines are not adjusted.", [formatDateTime(count.createdOn), counted, count.items.length])}
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate(false)
      }}
      submitting={save.isPending}
      submitLabel={t("Save counts")}
      extra={
        <>
          {count.status === 10 ? (
            <Button type="button" disabled={save.isPending || !counted} onClick={() => save.mutate(true)}>
              <SendIcon aria-hidden /> {t("Save and submit")}
            </Button>
          ) : null}
          {count.canApprove || count.approveBlockedReason ? (
            <Button
              type="button"
              disabled={approve.isPending || dirty || !count.canApprove}
              title={dirty ? t("Save your changes before approving") : (count.approveBlockedReason ?? undefined)}
              onClick={() => approve.mutate()}
            >
              <CheckIcon aria-hidden /> {t("Approve and post")}
            </Button>
          ) : null}
          <ConfirmAction
            trigger={
              <Button type="button" variant="ghost" className="text-destructive hover:text-destructive">
                <BanIcon aria-hidden /> {t("Cancel the count")}
              </Button>
            }
            title={t("Cancel the stock count?")}
            description={t("The counts entered are discarded; stock does not change.")}
            confirmLabel={t("Cancel the count")}
            onConfirm={() => cancel.mutateAsync()}
          />
        </>
      }
    >
      <div className="grid gap-4">
        {count.approveBlockedReason ? (
          <Alert>
            <AlertDescription>{count.approveBlockedReason}</AlertDescription>
          </Alert>
        ) : null}
        <Section
          title={t("Count sheet")}
          description={t("“Book” is the quantity when the count started. Sales during the count still take stock as usual; approving posts only the difference (counted − book).")}
          actions={
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setLines((all) => all.map((l) => (l.countedQuantity === null ? { ...l, countedQuantity: count.items.find((i) => i.id === l.id)!.systemQuantity } : l)))}
            >
              <ClipboardCheckIcon aria-hidden /> {t("Fill book quantities into uncounted lines")}
            </Button>
          }
        >
          <div className="flex flex-wrap items-center gap-2">
            <InputGroup className="w-72">
              <InputGroupInput aria-label={t("Search the count sheet")} placeholder={t("Product name or SKU…")} value={term} onChange={(e) => setTerm(e.target.value)} />
              <InputGroupAddon>
                <SearchIcon />
              </InputGroupAddon>
            </InputGroup>
            <Button type="button" variant={onlyOpen ? "secondary" : "outline"} size="sm" onClick={() => setOnlyOpen(!onlyOpen)}>
              {t("Uncounted lines only")}
            </Button>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("Products")}</TableHead>
                <TableHead className="text-right">{t("Book")}</TableHead>
                <TableHead className="w-32 text-right">{t("Counted quantity")}</TableHead>
                <TableHead className="text-right">{t("Difference")}</TableHead>
                {count.canSeeCost ? <TableHead className="text-right">{t("Difference value")}</TableHead> : null}
                <TableHead className="text-right">{t("Current stock")}</TableHead>
                <TableHead>{t("Note")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((i) => {
                const diff = diffOf(i)
                return (
                  <TableRow key={i.id}>
                    <TableCell>
                      <span className="grid">
                        <span className="font-medium">{i.productName}</span>
                        {i.sku ? <span className="text-xs text-muted-foreground">{i.sku}</span> : null}
                      </span>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{qty(i.systemQuantity)}</TableCell>
                    <TableCell>
                      <NumberInput decimals={0} min={0} aria-label={t("Counted quantity of {0}", [i.productName])} value={line(i.id).countedQuantity} onValueChange={(v) => setLine(i.id, { countedQuantity: v })} />
                    </TableCell>
                    <TableCell className={diff !== null && diff < 0 ? "text-right tabular-nums text-destructive" : "text-right tabular-nums"}>{diff === null ? "—" : signed(diff)}</TableCell>
                    {count.canSeeCost ? <TableCell className="text-right tabular-nums">{diff === null ? "—" : money(diff * (i.unitCost ?? 0))}</TableCell> : null}
                    <TableCell className="text-right tabular-nums text-muted-foreground">{qty(i.currentQuantity)}</TableCell>
                    <TableCell>
                      <Input aria-label={t("Note for {0}", [i.productName])} maxLength={1000} value={line(i.id).note} onChange={(e) => setLine(i.id, { note: e.target.value })} />
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell colSpan={3}>{t("Total difference")}</TableCell>
                <TableCell className="text-right tabular-nums">{signed(totalDiff)}</TableCell>
                {count.canSeeCost ? <TableCell className="text-right tabular-nums">{money(totalValue)}</TableCell> : null}
                <TableCell colSpan={2} />
              </TableRow>
            </TableFooter>
          </Table>
          {!shown.length ? <p className="text-sm text-muted-foreground">{t("No matching lines.")}</p> : null}
        </Section>
        <Section title={t("Note")}>
          <Textarea aria-label={t("Note of the stock count")} rows={2} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
        </Section>
      </div>
    </DialogForm>
  )
}

function CountView({ count }: { count: CountDetail }) {
  const money = useMoney()
  const status = COUNT_STATUS[count.status]
  const changed = count.items.filter((i) => i.difference !== null && i.difference !== 0)
  return (
    <DialogView
      title={
        <span className="flex flex-wrap items-center gap-2">
          {t("Stock count {0} · {1}", [count.number, count.warehouseName])} <StatusChip tone={status.tone}>{status.label}</StatusChip>
        </span>
      }
      description={t("Created {0} by {1}", [formatDateTime(count.createdOn), count.createdBy ?? "—"])}
    >
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]">
        <DetailSection title={t("Result")} description={t("{0} products, {1} lines with a difference", [count.items.length, changed.length])}>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">{t("Products")}</TableHead>
                <TableHead className="text-right">{t("Book")}</TableHead>
                <TableHead className="text-right">{t("Counted quantity")}</TableHead>
                <TableHead className="text-right">{t("Difference")}</TableHead>
                {count.canSeeCost ? <TableHead className="text-right">{t("Value")}</TableHead> : null}
                <TableHead className="pr-4">{t("Note")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {count.items.map((i) => (
                <TableRow key={i.id}>
                  <TableCell className="pl-4">
                    <span className="grid">
                      <span className="font-medium">{i.productName}</span>
                      {i.sku ? <span className="text-xs text-muted-foreground">{i.sku}</span> : null}
                    </span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{qty(i.systemQuantity)}</TableCell>
                  <TableCell className="text-right tabular-nums">{qty(i.countedQuantity)}</TableCell>
                  <TableCell className={i.difference !== null && i.difference < 0 ? "text-right tabular-nums text-destructive" : "text-right tabular-nums"}>
                    {i.difference === null ? "—" : signed(i.difference)}
                  </TableCell>
                  {count.canSeeCost ? <TableCell className="text-right tabular-nums">{money(i.differenceValue)}</TableCell> : null}
                  <TableCell className="pr-4 text-muted-foreground">{i.note ?? ""}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </DetailSection>
        <DetailSection title={t("Information")}>
          <DetailList>
            <DetailRow label={t("Inventory")}>{count.warehouseName}</DetailRow>
            <DetailRow label={t("Created by")}>{t("{0} · {1}", [count.createdBy ?? "—", formatDateTime(count.createdOn)])}</DetailRow>
            {count.completedOn ? <DetailRow label={t("Approve")}>{t("{0} · {1}", [count.completedBy ?? "—", formatDateTime(count.completedOn)])}</DetailRow> : null}
            {count.note ? <DetailRow label={t("Note")}>{count.note}</DetailRow> : null}
          </DetailList>
          {count.status === 30 ? (
            <p className="border-t px-4 py-3 text-sm">
              <Link className="text-primary hover:underline" to={`/stock-ledger?source=stock-count&sourceId=${count.id}`}>
                {t("View the count's ledger rows")}
              </Link>
            </p>
          ) : null}
        </DetailSection>
      </div>
    </DialogView>
  )
}
