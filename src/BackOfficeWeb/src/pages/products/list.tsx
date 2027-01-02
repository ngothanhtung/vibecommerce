import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { StatusDot, type StatusTone } from "@/components/status"
import { ChevronUpIcon, DownloadIcon, EyeIcon, EyeOffIcon, ImageIcon, PencilIcon, PlusIcon, Trash2Icon, UploadIcon } from "lucide-react"
import { useState } from "react"
import { Link, useNavigate, useSearchParams } from "react-router"
import { toast } from "sonner"
import { api, download, fetchGrid } from "@/lib/api"
import { useMoney } from "@/lib/format"
import { ConfirmAction } from "@/components/confirm"
import { DataTable, SelectionBar, formatSort, parseSort, useRowSelection } from "@/components/data-table"
import { EmptyState, ErrorState, PageHeader } from "@/components/common"
import { FilterBar, SearchInput } from "@/components/data-filter"
import { useUrlFilters, type FilterDef } from "@/lib/filters"
import { BulkOrganizeDialog, type BulkOrganize } from "./bulk"
import { flattenTree, type Category, type NamedOption } from "./model"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { usePageSize } from "@/lib/ui-store"
import { locale, t } from "@/lib/i18n"
import { shortLanguage, useContentLanguages, type StoreLanguage } from "@/lib/languages"
import { SectionMenu } from "@/components/detail-section"
import { DiscountSummaryCell } from "./product-discounts"
import { useProductDiscountSummaries } from "./discount-summaries"
import { Can, useCan } from "@/lib/session"

type ProductRow = {
  id: number
  name: string
  hasOptions: boolean
  isVisibleIndividually: boolean
  createdOn: string
  isPublished: boolean
  isFeatured: boolean
  isCallForPricing: boolean
  isAllowToOrder: boolean
  stockQuantity: number | null
  sku?: string | null
  price?: number
  thumbnailImageUrl?: string | null
  categoryNames?: string[]
  variantCount?: number
  /** Languages in which a text is not translated yet. */
  missingTranslations?: string[]
}


/** Filters of the product list (server-side, see ProductGridFilter). */
function productFilters(money: (value: number) => string, languages: StoreLanguage[]): FilterDef[] {
  return [
    {
      key: "status",
      field: "Status",
      label: t("Status"),
      type: "multi",
      options: [
        { value: "published", label: t("For sale") },
        { value: "hidden", label: t("Hidden") },
        { value: "stopped", label: t("Discontinued") },
      ],
    },
    {
      key: "category",
      field: "CategoryIds",
      label: t("Category"),
      type: "multi",
      numeric: true,
      load: async () =>
        flattenTree(await api<Category[]>("/api/categories")).map(({ category, depth }) => ({ value: String(category.id), label: category.name.split(" >> ").at(-1) ?? category.name, depth })),
    },
    {
      key: "brand",
      field: "BrandIds",
      label: t("Brands"),
      type: "multi",
      numeric: true,
      load: async () => (await api<NamedOption[]>("/api/brands")).map((b) => ({ value: String(b.id), label: b.name })),
    },
    {
      key: "stock",
      field: "Stock",
      label: t("Stock"),
      type: "multi",
      options: [
        { value: "in", label: t("In stock") },
        { value: "out", label: t("Out of stock") },
        { value: "untracked", label: t("Not tracked") },
      ],
    },
    {
      key: "kind",
      field: "Kind",
      label: t("Type"),
      type: "multi",
      options: [
        { value: "variants", label: t("Has variants") },
        { value: "simple", label: t("Simple product") },
        { value: "featured", label: t("Featured") },
        { value: "call-for-pricing", label: t("Call for pricing") },
      ],
    },
    ...(languages.length
      ? [{ key: "untranslated", field: "MissingTranslations", label: t("Missing translation"), type: "multi" as const, options: languages.map((l) => ({ value: l.id, label: l.name })) }]
      : []),
    { key: "price", field: "Price", label: t("Price"), type: "range", format: money },
    { key: "created", field: "Created", label: t("Created"), type: "date" },
    { key: "updated", field: "Updated", label: t("Updated"), type: "date" },
  ]
}

export default function ProductListPage() {
  const [params, setParams] = useSearchParams()
  const page = Number(params.get("page") ?? 1)
  const name = params.get("q") ?? ""
  const sort = parseSort(params.get("sort"), { predicate: "Id", reverse: true })
  const queryClient = useQueryClient()
  const money = useMoney()
  const { others: languages } = useContentLanguages()
  const filterDefs = productFilters(money, languages)
  const filters = useUrlFilters(filterDefs)
  const filtered = name !== "" || Object.keys(filters.values).length > 0

  const search = { Search: name || undefined, IsVisibleIndividually: true, ...filters.search }
  const pageSize = usePageSize()

  const query = useQuery({
    queryKey: ["products", page, pageSize, search, sort],
    queryFn: () => fetchGrid<ProductRow>("/api/products/grid", { page, pageSize, search, sort }),
    placeholderData: keepPreviousData,
  })
  const canManage = useCan()("catalog.products.manage")
  const selection = useRowSelection<ProductRow>(search, (p) => p.name)
  const [organizing, setOrganizing] = useState<BulkOrganize | null>(null)
  // Discounts reaching the products of this page (admins only): what every shopper gets now.
  const discounts = useProductDiscountSummaries(query.data?.items.map((p) => p.id) ?? [])

  const update = (next: Record<string, string | number | undefined>) => {
    const merged = new URLSearchParams(params)
    for (const [key, value] of Object.entries(next)) {
      if (value === undefined || value === "" || (key === "page" && value === 1)) merged.delete(key)
      else merged.set(key, String(value))
    }
    setParams(merged)
  }

  const [deleting, setDeleting] = useState<ProductRow | null>(null)
  const navigate = useNavigate()

  // Same filters as the list.
  const exportCsv = useMutation({
    mutationFn: () =>
      download("/api/products/export", { pagination: { start: 0, number: 0 }, search: { predicateObject: JSON.parse(JSON.stringify(search)) }, sort }, "products.csv"),
    onSuccess: () => toast.success(t("CSV file downloaded")),
  })

  const toggle = useMutation({
    mutationFn: (product: ProductRow) => api(`/api/products/change-status/${product.id}`, { method: "POST" }),
    onSuccess: (_, product) => {
      toast.success(product.isPublished ? t("Hid “{0}”", [product.name]) : t("“{0}” is now visible", [product.name]))
      queryClient.invalidateQueries({ queryKey: ["products"] })
    },
  })

  const bulk = useMutation({
    mutationFn: (change: Record<string, unknown>) =>
      api<{ changed: number }>("/api/products/bulk", { method: "POST", json: { ids: [...selection.selected.keys()], ...change } }),
    onSuccess: ({ changed }) => {
      toast.success(changed ? t("{0} products updated", [changed]) : t("The selected products were already like that."))
      setOrganizing(null)
      selection.setSelected(new Map())
      queryClient.invalidateQueries({ queryKey: ["products"] })
      queryClient.invalidateQueries({ queryKey: ["product"] })
    },
  })

  const remove = useMutation({
    mutationFn: (product: ProductRow) => api(`/api/products/${product.id}`, { method: "DELETE" }),
    onSuccess: (_, product) => {
      toast.success(t("Deleted “{0}”", [product.name]))
      queryClient.invalidateQueries({ queryKey: ["products"] })
    },
  })

  return (
    <>
      <PageHeader
        title={t("Products")}
        description={t("Manage products, prices and visibility in the store.")}
        actions={
          <>
            <Button variant="outline" disabled={exportCsv.isPending} onClick={() => exportCsv.mutate()}>
              <DownloadIcon aria-hidden /> {t("Export CSV")}
            </Button>
            <Can permission="catalog.products.manage">
              <Button variant="outline" render={<Link to="/products/import" />}>
                <UploadIcon aria-hidden /> {t("Import CSV")}
              </Button>
              <Button render={<Link to="/products/new" />}>
                <PlusIcon aria-hidden /> {t("Add product")}
              </Button>
            </Can>
          </>
        }
      />

      <div className="mb-4">
        <FilterBar defs={filterDefs} filters={filters}>
          <SearchInput label={t("Search by name, SKU or barcode")} placeholder={t("Name, SKU, barcode…")} value={name} onChange={(q) => update({ q, page: 1 })} />
        </FilterBar>
      </div>

      {query.error ? (
        <ErrorState error={query.error} />
      ) : (
        <DataTable
          caption={t("Product list")}
          rows={query.data?.items}
          isLoading={query.isLoading}
          getRowKey={(p) => p.id}
          rowHref={(p) => `/products/${p.id}`}
          page={page}
          pageCount={query.data?.numberOfPages ?? 1}
          total={query.data?.totalRecord}
          onPageChange={(next) => update({ page: next })}
          sort={sort}
          onSortChange={(next) => update({ sort: formatSort(next), page: 1 })}
          selection={canManage ? selection : undefined}
          empty={
            <EmptyState
              title={filtered ? t("No products match the filters") : t("No products yet")}
              description={filtered ? t("Try another search term or remove some filters.") : t("Add your first product to start selling.")}
              action={
                filtered ? (
                  <Button variant="outline" onClick={() => setParams(new URLSearchParams())}>
                    {t("Clear filters")}
                  </Button>
                ) : (
                  <Can permission="catalog.products.manage"><Button render={<Link to="/products/new" />}>{t("Add product")}</Button></Can>
                )
              }
            />
          }
          columns={[
            {
              key: "name",
              sortKey: "Name",
              header: t("Products"),
              cell: (p) => (
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid h-8 w-6 shrink-0 place-items-center overflow-hidden rounded-sm border bg-muted/40">
                    {p.thumbnailImageUrl ? <img src={p.thumbnailImageUrl} alt="" className="size-full object-cover" /> : <ImageIcon className="size-3 text-muted-foreground" aria-hidden />}
                  </span>
                  <Link to={`/products/${p.id}`} className="truncate hover:underline">
                    {p.name}
                  </Link>
                </div>
              ),
            },
            {
              key: "featured",
              sortKey: "IsFeatured",
              header: t("Featured"),
              cell: (p) => (p.isFeatured ? <StatusDot tone="blue">{t("Featured")}</StatusDot> : <span className="text-muted-foreground">—</span>),
            },
            {
              key: "categories",
              header: t("Category"),
              cell: (p) => {
                const names = p.categoryNames ?? []
                if (!names.length) return <span className="text-muted-foreground">—</span>
                return (
                  <span className="text-muted-foreground">
                    {names.slice(0, 2).join(", ")}
                    {names.length > 2 ? <span className="text-xs"> {t("+ {0} more", [names.length - 2])}</span> : null}
                  </span>
                )
              },
            },
            {
              key: "variants",
              header: t("Variations"),
              cell: (p) => <span className="text-muted-foreground">{p.variantCount ? t("{0} variants", [p.variantCount]) : "—"}</span>,
            },
            {
              key: "price",
              sortKey: "Price",
              header: t("Price"),
              className: "text-right tabular-nums",
              cell: (p) => (p.price !== undefined ? money(p.price) : <span className="text-muted-foreground">—</span>),
            },
            ...(discounts.enabled
              ? [{ key: "discount", header: t("Discount"), cell: (p: ProductRow) => <DiscountSummaryCell summary={discounts.byId.get(p.id)} /> }]
              : []),
            { key: "stock", sortKey: "StockQuantity", header: t("Stock"), className: "text-right tabular-nums", cell: (p) => (p.stockQuantity ?? 0).toLocaleString(locale) },
            ...(languages.length
              ? [
                  {
                    key: "translations",
                    header: t("Translations"),
                    cell: (p: ProductRow) =>
                      p.missingTranslations?.length ? (
                        <StatusDot tone="amber">{t("Missing {0}", [p.missingTranslations.map(shortLanguage).join(", ")])}</StatusDot>
                      ) : (
                        <StatusDot tone="green">{t("All translated")}</StatusDot>
                      ),
                  },
                ]
              : []),
            {
              key: "status",
              sortKey: "IsPublished",
              header: t("Status"),
              cell: (p) => {
                const [tone, label]: [StatusTone, string] = !p.isPublished
                  ? ["grey", t("Hidden")]
                  : !p.isAllowToOrder
                    ? ["amber", t("Discontinued")]
                    : ["green", t("For sale")]
                return <StatusDot tone={tone}>{label}</StatusDot>
              },
            },
            {
              key: "actions",
              header: <span className="sr-only">{t("Actions")}</span>,
              className: "w-12 text-right",
              cell: (p) => (
                <SectionMenu label={p.name}>
                  <DropdownMenuItem onClick={() => navigate(`/products/${p.id}`)}>
                    <PencilIcon aria-hidden /> {t("Edit")}
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={toggle.isPending} onClick={() => toggle.mutate(p)}>
                    {p.isPublished ? <EyeOffIcon aria-hidden /> : <EyeIcon aria-hidden />} {p.isPublished ? t("Hide from store") : t("Show in store")}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onClick={() => setDeleting(p)}>
                    <Trash2Icon aria-hidden /> {t("Delete")}
                  </DropdownMenuItem>
                </SectionMenu>
              ),
            },
          ]}
        />
      )}
      <SelectionBar selection={selection}>
        <Button variant="outline" size="sm" disabled={bulk.isPending} onClick={() => bulk.mutate({ isPublished: true })}>
          <EyeIcon aria-hidden /> {t("Show")}
        </Button>
        <Button variant="outline" size="sm" disabled={bulk.isPending} onClick={() => bulk.mutate({ isPublished: false })}>
          <EyeOffIcon aria-hidden /> {t("Hide")}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" size="sm" disabled={bulk.isPending} />}>
            {t("Classification")} <ChevronUpIcon aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="center" side="top" className="w-56">
            <DropdownMenuItem onClick={() => setOrganizing("add")}>{t("Add to category…")}</DropdownMenuItem>
            <DropdownMenuItem onClick={() => setOrganizing("remove")}>{t("Remove from category…")}</DropdownMenuItem>
            <DropdownMenuItem onClick={() => setOrganizing("brand")}>{t("Change brand…")}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SelectionBar>
      <BulkOrganizeDialog mode={organizing} count={selection.selected.size} saving={bulk.isPending} onClose={() => setOrganizing(null)} onSave={(change) => bulk.mutate(change)} />
      {/* Opened from a row menu, so the confirmation lives outside the (closing) menu. */}
      <ConfirmAction
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t("Delete “{0}”?", [deleting?.name ?? ""])}
        description={t("The product will be removed from the store. Past orders with this product are kept.")}
        confirmLabel={t("Delete product")}
        onConfirm={() => remove.mutateAsync(deleting!)}
      />
    </>
  )
}
