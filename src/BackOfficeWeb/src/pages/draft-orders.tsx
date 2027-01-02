import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { PlusIcon } from "lucide-react"
import { Link, useSearchParams } from "react-router"
import { fetchGrid } from "@/lib/api"
import { formatDateTime, useMoney } from "@/lib/format"
import { locale, t } from "@/lib/i18n"
import { usePageSize } from "@/lib/ui-store"
import { EmptyState, ErrorState, PageHeader, SelectInput } from "@/components/common"
import { SearchInput } from "@/components/data-filter"
import { DataTable, useUrlSort } from "@/components/data-table"
import { Button } from "@/components/ui/button"

type DraftRow = {
  id: number
  customerName: string | null
  customerPhone: string | null
  itemCount: number
  estimatedTotal: number
  note: string | null
  createdBy: string
  latestUpdatedOn: string
  orderId: number | null
}

/** Orders saved with "Save draft" in the create form; they hold no stock until they are placed. */
export function DraftOrderListPage() {
  const money = useMoney()
  const pageSize = usePageSize()
  const [params, setParams] = useSearchParams()
  const page = Number(params.get("page") ?? 1)
  const q = params.get("q") ?? ""
  const state = params.get("state") ?? "open"
  const [sort, setSort] = useUrlSort({ predicate: "LatestUpdatedOn", reverse: true })
  const query = useQuery({
    queryKey: ["draft-orders", page, pageSize, sort, q, state],
    queryFn: () => fetchGrid<DraftRow>("/api/draft-orders/grid", { page, pageSize, search: { Search: q || undefined, State: state }, sort }),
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

  const create = (
    <Button render={<Link to="/orders/new" />}>
      <PlusIcon aria-hidden /> {t("Create order")}
    </Button>
  )

  return (
    <>
      <PageHeader title={t("Draft orders")} description={t("Orders being prepared; no stock is held yet. Open one to finish it and place the order.")} actions={create} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SelectInput
          aria-label={t("Status")}
          className="w-48"
          value={state}
          onValueChange={(value) => update({ state: value === "open" ? undefined : value, page: 1 })}
          options={[
            { value: "open", label: t("Still a draft") },
            { value: "done", label: t("Order created") },
          ]}
        />
        <SearchInput label={t("Search draft orders")} placeholder={t("Draft number, name, phone, note…")} value={q} onChange={(value) => update({ q: value, page: 1 })} />
      </div>
      {query.error ? (
        <ErrorState error={query.error} />
      ) : (
        <DataTable
          caption={t("List of draft orders")}
          rows={query.data?.items}
          isLoading={query.isLoading}
          getRowKey={(d) => d.id}
          rowHref={(d) => (d.orderId ? `/orders/${d.orderId}` : `/draft-orders/${d.id}`)}
          page={page}
          pageCount={query.data?.numberOfPages ?? 1}
          total={query.data?.totalRecord}
          onPageChange={(next) => update({ page: next })}
          sort={sort}
          onSortChange={setSort}
          empty={
            <EmptyState
              title={q ? t("No matching draft orders") : state === "done" ? t("No draft has become an order yet") : t("No draft orders")}
              description={q ? t("Try another search term.") : t("When an order cannot be placed yet, press “Save draft” and finish it later.")}
              action={q || state === "done" ? undefined : create}
            />
          }
          columns={[
            {
              key: "id",
              sortKey: "Id",
              header: t("Draft orders"),
              cell: (d) => (
                <Link className="font-medium hover:underline" to={`/draft-orders/${d.id}`}>
                  #{d.id}
                </Link>
              ),
            },
            {
              key: "customer",
              sortKey: "Customer.FullName",
              header: t("Customers"),
              cell: (d) =>
                d.customerName ? (
                  <span className="grid">
                    {d.customerName}
                    {d.customerPhone ? <span className="text-xs text-muted-foreground">{d.customerPhone}</span> : null}
                  </span>
                ) : (
                  <span className="text-muted-foreground">{t("No customer yet")}</span>
                ),
            },
            { key: "items", sortKey: "ItemCount", header: t("Quantity"), className: "text-right tabular-nums", cell: (d) => d.itemCount.toLocaleString(locale) },
            { key: "total", sortKey: "EstimatedTotal", header: t("Subtotal"), className: "text-right tabular-nums", cell: (d) => money(d.estimatedTotal) },
            { key: "note", header: t("Note"), className: "max-w-64 truncate text-muted-foreground", cell: (d) => d.note },
            { key: "by", sortKey: "CreatedBy.FullName", header: t("Created by"), className: "text-muted-foreground", cell: (d) => d.createdBy },
            { key: "updated", sortKey: "LatestUpdatedOn", header: t("Update"), className: "text-muted-foreground", cell: (d) => formatDateTime(d.latestUpdatedOn) },
            ...(state === "done"
              ? [
                  {
                    key: "order",
                    header: t("Orders"),
                    cell: (d: DraftRow) =>
                      d.orderId ? (
                        <Link className="text-primary hover:underline" to={`/orders/${d.orderId}`}>
                          #{d.orderId}
                        </Link>
                      ) : (
                        "—"
                      ),
                  },
                ]
              : []),
          ]}
        />
      )}
    </>
  )
}
