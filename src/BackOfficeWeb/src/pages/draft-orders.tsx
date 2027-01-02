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

/** Orders saved with "Lưu nháp" in the create form; they hold no stock until they are placed. */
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
      <PlusIcon aria-hidden /> {t("Tạo đơn")}
    </Button>
  )

  return (
    <>
      <PageHeader title={t("Đơn nháp")} description={t("Đơn đang nhập dở, chưa giữ hàng trong kho. Mở ra để nhập tiếp và tạo thành đơn.")} actions={create} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SelectInput
          aria-label={t("Trạng thái")}
          className="w-48"
          value={state}
          onValueChange={(value) => update({ state: value === "open" ? undefined : value, page: 1 })}
          options={[
            { value: "open", label: t("Đang nháp") },
            { value: "done", label: t("Đã tạo đơn") },
          ]}
        />
        <SearchInput label={t("Tìm đơn nháp")} placeholder={t("Mã nháp, tên, SĐT, ghi chú…")} value={q} onChange={(value) => update({ q: value, page: 1 })} />
      </div>
      {query.error ? (
        <ErrorState error={query.error} />
      ) : (
        <DataTable
          caption={t("Danh sách đơn nháp")}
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
              title={q ? t("Không có đơn nháp phù hợp") : state === "done" ? t("Chưa có đơn nháp nào thành đơn hàng") : t("Chưa có đơn nháp")}
              description={q ? t("Thử từ khoá khác.") : t("Khi tạo đơn mà chưa chốt được, bấm “Lưu nháp” để làm tiếp sau.")}
              action={q || state === "done" ? undefined : create}
            />
          }
          columns={[
            {
              key: "id",
              sortKey: "Id",
              header: t("Đơn nháp"),
              cell: (d) => (
                <Link className="font-medium hover:underline" to={`/draft-orders/${d.id}`}>
                  #{d.id}
                </Link>
              ),
            },
            {
              key: "customer",
              sortKey: "Customer.FullName",
              header: t("Khách hàng"),
              cell: (d) =>
                d.customerName ? (
                  <span className="grid">
                    {d.customerName}
                    {d.customerPhone ? <span className="text-xs text-muted-foreground">{d.customerPhone}</span> : null}
                  </span>
                ) : (
                  <span className="text-muted-foreground">{t("Chưa chọn khách")}</span>
                ),
            },
            { key: "items", sortKey: "ItemCount", header: t("Số lượng"), className: "text-right tabular-nums", cell: (d) => d.itemCount.toLocaleString(locale) },
            { key: "total", sortKey: "EstimatedTotal", header: t("Tạm tính"), className: "text-right tabular-nums", cell: (d) => money(d.estimatedTotal) },
            { key: "note", header: t("Ghi chú"), className: "max-w-64 truncate text-muted-foreground", cell: (d) => d.note },
            { key: "by", sortKey: "CreatedBy.FullName", header: t("Người tạo"), className: "text-muted-foreground", cell: (d) => d.createdBy },
            { key: "updated", sortKey: "LatestUpdatedOn", header: t("Cập nhật"), className: "text-muted-foreground", cell: (d) => formatDateTime(d.latestUpdatedOn) },
            ...(state === "done"
              ? [
                  {
                    key: "order",
                    header: t("Đơn hàng"),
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
