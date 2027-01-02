import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react"
import { Link, useParams, useSearchParams } from "react-router"
import { toast } from "sonner"
import { api, fetchGrid } from "@/lib/api"
import { formatDate, formatDateTime, useMoney } from "@/lib/format"
import { useUrlFilters, type FilterDef } from "@/lib/filters"
import { usePageSize } from "@/lib/ui-store"
import { t } from "@/lib/i18n"
import { Can, useCan } from "@/lib/session"
import { ConfirmAction } from "@/components/confirm"
import { DataTable, useUrlSort } from "@/components/data-table"
import { EmptyState, ErrorState, PageHeader } from "@/components/common"
import { FilterBar, SearchInput } from "@/components/data-filter"
import { PortalAccountFormPage, PortalAccountStatus } from "@/components/portal-account"
import { Button } from "@/components/ui/button"

/*
  The store's own delivery people (api/shippers). They sign in to the shipper portal on the storefront (/shipper), see only
  the manual shipments assigned to them (shipment dialog > "Người giao hàng") and report pickup / delivery from their phone.
*/

type ShipperRow = {
  id: number
  email: string
  fullName: string
  phoneNumber: string | null
  isActive: boolean
  createdOn: string
  lastSignedInOn: string | null
  isPendingInvite: boolean
  openShipments: number
  delivered30Days: number
  codHeldCount: number
  codHeldAmount: number
}

const SHIPPER_FILTERS: FilterDef[] = [
  {
    key: "status",
    field: "Status",
    label: t("Status"),
    type: "multi",
    options: [
      { value: "active", label: t("Active") },
      { value: "inactive", label: t("Disabled") },
    ],
  },
]

export function ShipperListPage() {
  const queryClient = useQueryClient()
  const canManage = useCan()("shippers.manage")
  const money = useMoney()
  const [params, setParams] = useSearchParams()
  const page = Number(params.get("page") ?? 1)
  const q = params.get("q") ?? ""
  const filters = useUrlFilters(SHIPPER_FILTERS)
  const [sort, setSort] = useUrlSort({ predicate: "FullName", reverse: false })
  const pageSize = usePageSize()

  const query = useQuery({
    queryKey: ["shippers", page, pageSize, sort, q, filters.search],
    queryFn: () => fetchGrid<ShipperRow>("/api/shippers/grid", { page, pageSize, search: { Search: q || undefined, ...filters.search }, sort }),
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

  const remove = useMutation({
    mutationFn: (row: ShipperRow) => api(`/api/shippers/${row.id}`, { method: "DELETE" }),
    onSuccess: (_, row) => {
      toast.success(t("Deleted the account {0}", [row.email]))
      queryClient.invalidateQueries({ queryKey: ["shippers"] })
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : String(error)),
  })

  return (
    <>
      <PageHeader
        title={t("Shippers")}
        description={t("The store's own delivery people (own delivery, no carrier). They sign in to the shipper portal on the storefront (/shipper) and only see the shipments assigned to them.")}
        actions={
          <Can permission="shippers.manage">
            <Button render={<Link to="/shippers/new" />}>
              <PlusIcon aria-hidden /> {t("Add shipper")}
            </Button>
          </Can>
        }
      />
      <div className="mb-4">
        <FilterBar defs={SHIPPER_FILTERS} filters={filters}>
          <SearchInput label={t("Search by name, email or phone")} placeholder={t("Name, email, phone…")} value={q} onChange={(value) => update({ q: value, page: 1 })} />
        </FilterBar>
      </div>
      {query.error ? (
        <ErrorState error={query.error} />
      ) : (
        <DataTable
          caption={t("Shipper list")}
          sort={sort}
          onSortChange={setSort}
          rows={query.data?.items}
          isLoading={query.isLoading}
          getRowKey={(r) => r.id}
          rowHref={(r) => `/shippers/${r.id}`}
          page={page}
          pageCount={query.data?.numberOfPages ?? 1}
          total={query.data?.totalRecord}
          onPageChange={(next) => update({ page: next })}
          empty={<EmptyState title={t("No shippers yet")} description={t("Add shippers to hand them your own-delivery shipments.")} />}
          columns={[
            {
              key: "name",
              sortKey: "FullName",
              header: t("Full name"),
              cell: (r) => (
                <div className="grid">
                  <Link to={`/shippers/${r.id}`} className="font-medium hover:text-primary hover:underline">
                    {r.fullName}
                  </Link>
                  <span className="text-xs text-muted-foreground">{r.email}</span>
                </div>
              ),
            },
            { key: "phone", header: t("Phone number"), className: "tabular-nums", cell: (r) => r.phoneNumber ?? "—" },
            { key: "status", sortKey: "IsActive", header: t("Status"), cell: (r) => <PortalAccountStatus account={r} /> },
            {
              key: "open",
              header: t("Delivering"),
              className: "text-right tabular-nums",
              cell: (r) =>
                r.openShipments ? (
                  <Link className="hover:text-primary hover:underline" to={`/shipments?shipper=${r.id}&status=10,20,30,40,60,70,95`}>
                    {r.openShipments}
                  </Link>
                ) : (
                  "0"
                ),
            },
            { key: "delivered", header: t("Delivered (30 days)"), className: "text-right tabular-nums", cell: (r) => r.delivered30Days },
            {
              key: "cod",
              header: t("Cash on delivery not handed over"),
              className: "text-right tabular-nums",
              cell: (r) =>
                r.codHeldCount ? (
                  <Link className="hover:text-primary hover:underline" to={`/shipments?shipper=${r.id}&cod=held`}>
                    {money(r.codHeldAmount)} ({r.codHeldCount})
                  </Link>
                ) : (
                  "—"
                ),
            },
            {
              key: "lastSignedIn",
              sortKey: "LastSignedInOn",
              header: t("Last sign-in"),
              className: "text-muted-foreground",
              cell: (r) => (r.lastSignedInOn ? formatDateTime(r.lastSignedInOn) : t("Never signed in")),
            },
            { key: "created", sortKey: "CreatedOn", header: t("Created"), className: "text-muted-foreground", cell: (r) => formatDate(r.createdOn) },
            {
              key: "actions",
              header: <span className="sr-only">{t("Actions")}</span>,
              className: "w-24 text-right",
              cell: (r) => (
                <div className="flex justify-end gap-1">
                  <Button variant="ghost" size="icon-sm" aria-label={t("Edit {0}", [r.fullName])} render={<Link to={`/shippers/${r.id}`} />}>
                    <PencilIcon />
                  </Button>
                  {canManage ? (
                    <ConfirmAction
                      trigger={
                        <Button variant="ghost" size="icon-sm" aria-label={t("Delete {0}", [r.fullName])} className="text-destructive hover:text-destructive">
                          <Trash2Icon />
                        </Button>
                      }
                      title={t("Delete the account {0}?", [r.email])}
                      description={t("This shipper can no longer sign in to the shipper portal. Shipments they delivered keep their name.")}
                      confirmLabel={t("Delete account")}
                      onConfirm={() => remove.mutateAsync(r)}
                    />
                  ) : null}
                </div>
              ),
            },
          ]}
        />
      )}
    </>
  )
}

export function ShipperFormPage() {
  const { id } = useParams()
  const canManage = useCan()("shippers.manage")
  return (
    <PortalAccountFormPage
      id={id}
      endpoint="/api/shippers"
      canManage={canManage}
      invalidate={[["shippers"], ["shipment-shippers"]]}
      titles={{ create: t("Add shipper"), edit: t("Shippers") }}
      portalNote={t("Signs in to the shipper portal on the storefront: /shipper.")}
    />
  )
}
