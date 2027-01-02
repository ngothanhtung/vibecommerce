import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { CheckIcon, ImagePlusIcon, LanguagesIcon, MailIcon, PencilIcon, PlusIcon, SearchIcon, Trash2Icon, XIcon } from "lucide-react"
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react"
import { Link, useNavigate, useParams, useSearchParams } from "react-router"
import { toast } from "sonner"
import { api, fetchGrid, toFormData } from "@/lib/api"
import { formatDateTime, slugify } from "@/lib/format"
import { REVIEW_STATUS } from "@/lib/labels"
import { FlagDot, StatusDot } from "@/components/status"
import { ConfirmAction } from "@/components/confirm"
import { DataTable, useUrlSort, type SortValue } from "@/components/data-table"
import { EmptyState, ErrorState, Field, PageHeader, Section, SelectInput, SwitchField, CheckboxField } from "@/components/common"
import { FilterBar, SearchInput } from "@/components/data-filter"
import { useUrlFilters, type FilterDef } from "@/lib/filters"
import { RichTextEditor } from "@/components/rich-text-editor"
import { ProductPicker, type ProductLink } from "@/pages/products/parts"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { FieldError } from "@/components/ui/field"
import { Item, ItemContent, ItemDescription, ItemTitle } from "@/components/ui/item"
import { DialogForm, DialogLoading, useRouteDialog } from "@/components/form-dialog"
import { dialogHeaderBar } from "@/lib/dialog"
import { usePageSize } from "@/lib/ui-store"
import { t } from "@/lib/i18n"
import { DateTimePicker } from "@/components/date-picker"
import { NumberInput } from "@/components/number-input"
import { Can } from "@/lib/session"

type Named = { id: number; name: string }

function SearchBox({ placeholder, onSearch }: { placeholder: string; onSearch: (term: string) => void }) {
  const [term, setTerm] = useState("")
  return (
    <form
      className="mb-4 flex flex-wrap items-center gap-2"
      role="search"
      onSubmit={(e) => {
        e.preventDefault()
        onSearch(term.trim())
      }}
    >
      <InputGroup className="w-full max-w-sm">
        <InputGroupInput aria-label={placeholder} placeholder={placeholder} value={term} onChange={(e) => setTerm(e.target.value)} />
        <InputGroupAddon>
          <SearchIcon />
        </InputGroupAddon>
      </InputGroup>
      <Button type="submit" variant="secondary">
        {t("Search")}
      </Button>
    </form>
  )
}

/* =====================================================================
 * Moderation: product comments (Q&A) and replies to reviews
 * ===================================================================== */

type ModerationRow = { id: number; status: string; createdOn: string; entityName: string; entitySlug: string; name: string; text: string; context?: string }

const MODERATION = {
  comments: {
    title: t("Product Q&A"),
    description: t("Questions and answers posted on product pages. Only approved ones appear in the store."),
    grid: "/api/comments/grid",
    change: (id: number) => `/api/comments/change-status/${id}`,
    map: (r: Record<string, unknown>): ModerationRow => ({
      id: Number(r.id),
      status: String(r.status),
      createdOn: String(r.createdOn),
      entityName: String(r.entityName ?? ""),
      entitySlug: String(r.entitySlug ?? ""),
      name: String(r.commenterName ?? ""),
      text: String(r.commentText ?? ""),
      context: r.type === "Reply" ? t("Reply") : t("Question"),
    }),
  },
  replies: {
    title: t("Review replies"),
    description: t("Replies customers write under product reviews."),
    grid: "/api/review-replies/grid",
    change: (id: number) => `/api/review-replies/change-status/${id}`,
    map: (r: Record<string, unknown>): ModerationRow => ({
      id: Number(r.id),
      status: String(r.status),
      createdOn: String(r.createdOn),
      entityName: String(r.entityName ?? ""),
      entitySlug: String(r.entitySlug ?? ""),
      name: String(r.replierName ?? ""),
      text: String(r.comment ?? ""),
      context: r.reviewTitle ? t("About the review “{0}”", [r.reviewTitle]) : undefined,
    }),
  },
}

/** Filters of the moderation lists (server-side, see ModerationGridFilter). */
const MODERATION_FILTERS: FilterDef[] = [
  {
    key: "status",
    field: "Statuses",
    label: t("Status"),
    type: "multi",
    numeric: true,
    options: Object.values(REVIEW_STATUS).map((s) => ({ value: String(s.id), label: s.label })),
  },
  { key: "created", field: "Created", label: t("Submitted"), type: "date" },
]

export function ModerationPage({ kind }: { kind: keyof typeof MODERATION }) {
  const spec = MODERATION[kind]
  const queryClient = useQueryClient()
  const [params, setParams] = useSearchParams()
  const page = Number(params.get("page") ?? 1)
  const q = params.get("q") ?? ""
  const filters = useUrlFilters(MODERATION_FILTERS)
  const [sort, setSort] = useUrlSort({ predicate: "CreatedOn", reverse: true })
  const pageSize = usePageSize()
  const query = useQuery({
    queryKey: [kind, page, pageSize, sort, q, filters.search],
    queryFn: async () => {
      const result = await fetchGrid<Record<string, unknown>>(spec.grid, { page, pageSize, search: { Search: q || undefined, ...filters.search }, sort })
      return { ...result, items: result.items.map(spec.map) }
    },
    placeholderData: keepPreviousData,
  })
  const change = useMutation({
    mutationFn: ({ row, statusId }: { row: ModerationRow; statusId: number }) => api(spec.change(row.id), { method: "POST", json: statusId }),
    onSuccess: (_, { statusId }) => {
      toast.success(statusId === REVIEW_STATUS.Approved.id ? t("Approved") : t("Rejected"))
      queryClient.invalidateQueries({ queryKey: [kind] })
    },
  })
  const setFilter = (next: Record<string, string>) => {
    const merged = new URLSearchParams(params)
    for (const [k, v] of Object.entries(next)) {
      if (v) merged.set(k, v)
      else merged.delete(k)
    }
    setParams(merged)
  }

  return (
    <>
      <PageHeader title={spec.title} description={spec.description} />
      <div className="mb-4">
        <FilterBar defs={MODERATION_FILTERS} filters={filters}>
          <SearchInput label={t("Search by author or product")} placeholder={t("Author or product…")} value={q} onChange={(value) => setFilter({ q: value, page: "" })} />
        </FilterBar>
      </div>
      {query.error ? (
        <ErrorState error={query.error} />
      ) : (
        <DataTable
          caption={spec.title}
          sort={sort}
          onSortChange={setSort}
          rows={query.data?.items}
          isLoading={query.isLoading}
          getRowKey={(r) => r.id}
          empty={<EmptyState title={q || Object.keys(filters.values).length ? t("Nothing matches the filters") : t("No content yet")} />}
          page={page}
          pageCount={query.data?.numberOfPages}
          total={query.data?.totalRecord}
          onPageChange={(p) => setFilter({ page: p > 1 ? String(p) : "" })}
          columns={[
            {
              key: "text",
              header: t("Content"),
              className: "max-w-xl whitespace-normal",
              cell: (r) => (
                <div className="grid gap-1">
                  <span className="text-sm">{r.text}</span>
                  <span className="text-xs text-muted-foreground">
                    {r.name}
                    {r.context ? `, ${r.context}` : ""}
                  </span>
                </div>
              ),
            },
            {
              key: "entity", sortKey: "EntityName",
              header: t("Products"),
              cell: (r) => (
                <a className="hover:underline" href={`/${r.entitySlug}`} target="_blank" rel="noreferrer">
                  {r.entityName}
                </a>
              ),
            },
            {
              key: "status", sortKey: "Status",
              header: t("Status"),
              cell: (r) => {
                const meta = REVIEW_STATUS[r.status]
                return <StatusDot tone={meta?.tone ?? "grey"}>{meta?.label ?? r.status}</StatusDot>
              },
            },
            { key: "created", sortKey: "CreatedOn", header: t("Sent at"), className: "text-muted-foreground", cell: (r) => formatDateTime(r.createdOn) },
            {
              key: "actions",
              header: <span className="sr-only">{t("Actions")}</span>,
              className: "w-px whitespace-nowrap text-right",
              cell: (r) => (
                <div className="flex justify-end gap-1">
                  <Button variant="outline" size="sm" disabled={r.status === "Approved" || change.isPending} onClick={() => change.mutate({ row: r, statusId: REVIEW_STATUS.Approved.id })}>
                    <CheckIcon aria-hidden /> {t("Approve")}
                  </Button>
                  <Button variant="ghost" size="sm" disabled={r.status === "NotApproved" || change.isPending} onClick={() => change.mutate({ row: r, statusId: REVIEW_STATUS.NotApproved.id })}>
                    <XIcon aria-hidden /> {t("Reject")}
                  </Button>
                </div>
              ),
            },
          ]}
        />
      )}
    </>
  )
}

/* =====================================================================
 * Contact messages
 * ===================================================================== */

type ContactRow = { id: number; fullName: string; contactArea: string | null; createdOn: string; content: string }
type ContactDetail = { fullName: string; phoneNumber: string | null; emailAddress: string | null; address: string | null; content: string; contactArea: string | null; createdOn: string }

export function ContactListPage() {
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState("")
  const [open, setOpen] = useState<number | null>(null)
  const [sort, setSort] = useUrlSort({ predicate: "CreatedOn", reverse: true }, () => setPage(1))
  const pageSize = usePageSize()
  const query = useQuery({
    queryKey: ["contacts", page, pageSize, sort, search],
    queryFn: () => fetchGrid<ContactRow>("/api/contacts/grid", { page, pageSize, search: { FullName: search }, sort }),
    placeholderData: keepPreviousData,
  })
  const detail = useQuery({ queryKey: ["contacts", "detail", open], queryFn: () => api<ContactDetail>(`/api/contacts/${open}`), enabled: open !== null })
  const remove = useMutation({
    mutationFn: (r: ContactRow) => api(`/api/contacts/${r.id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success(t("Message deleted"))
      queryClient.invalidateQueries({ queryKey: ["contacts"] })
    },
  })
  const d = detail.data
  return (
    <>
      <PageHeader
        title={t("Contact messages")}
        description={t("Messages sent through the store's contact form.")}
        actions={
          <Button variant="outline" render={<Link to="/contact-areas" />}>
            {t("Contact topics")}
          </Button>
        }
      />
      <SearchBox
        placeholder={t("Search by sender name…")}
        onSearch={(term) => {
          setPage(1)
          setSearch(term)
        }}
      />
      {query.error ? (
        <ErrorState error={query.error} />
      ) : (
        <DataTable
          caption={t("Contacts")}
          sort={sort}
          onSortChange={setSort}
          rows={query.data?.items}
          isLoading={query.isLoading}
          getRowKey={(r) => r.id}
          empty={<EmptyState title={t("No contacts yet")} />}
          page={page}
          pageCount={query.data?.numberOfPages}
          total={query.data?.totalRecord}
          onPageChange={setPage}
          columns={[
            {
              key: "name", sortKey: "FullName",
              header: t("Sender"),
              cell: (r) => (
                <Button variant="link" onClick={() => setOpen(r.id)}>
                  {r.fullName}
                </Button>
              ),
            },
            { key: "area", sortKey: "ContactArea.Name", header: t("Topic"), cell: (r) => r.contactArea ?? "—" },
            { key: "content", header: t("Content"), className: "max-w-md truncate text-muted-foreground", cell: (r) => r.content },
            { key: "created", sortKey: "CreatedOn", header: t("Sent at"), className: "text-muted-foreground", cell: (r) => formatDateTime(r.createdOn) },
            {
              key: "actions",
              header: <span className="sr-only">{t("Actions")}</span>,
              className: "w-px text-right",
              cell: (r) => (
                <ConfirmAction
                  trigger={
                    <Button variant="ghost" size="icon-sm" aria-label={t("Delete the message from {0}", [r.fullName])} className="text-destructive hover:text-destructive">
                      <Trash2Icon />
                    </Button>
                  }
                  title={t("Delete this message?")}
                  description={t("The message will be deleted permanently.")}
                  confirmLabel={t("Delete")}
                  onConfirm={() => remove.mutateAsync(r)}
                />
              ),
            },
          ]}
        />
      )}
      <Dialog open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader className={dialogHeaderBar}>
            <DialogTitle>{d?.fullName ?? t("Contacts")}</DialogTitle>
            <DialogDescription>{d ? t("{0}, sent at {1}", [d.contactArea ?? t("No topic"), formatDateTime(d.createdOn)]) : t("Loading…")}</DialogDescription>
          </DialogHeader>
          {d ? (
            <div className="grid gap-3 text-sm">
              <dl className="grid gap-1">
                {d.emailAddress ? (
                  <div className="flex gap-2">
                    <dt className="w-24 text-muted-foreground">Email</dt>
                    <dd>
                      <a className="text-primary hover:underline" href={`mailto:${d.emailAddress}`}>
                        {d.emailAddress}
                      </a>
                    </dd>
                  </div>
                ) : null}
                {d.phoneNumber ? (
                  <div className="flex gap-2">
                    <dt className="w-24 text-muted-foreground">{t("Phone")}</dt>
                    <dd>{d.phoneNumber}</dd>
                  </div>
                ) : null}
                {d.address ? (
                  <div className="flex gap-2">
                    <dt className="w-24 text-muted-foreground">{t("Address")}</dt>
                    <dd>{d.address}</dd>
                  </div>
                ) : null}
              </dl>
              <p className="whitespace-pre-line rounded-lg bg-muted p-3">{d.content}</p>
            </div>
          ) : (
            <Skeleton className="h-32 w-full" />
          )}
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>{t("Close")}</DialogClose>
            {d?.emailAddress ? (
              <Button render={<a href={`mailto:${d.emailAddress}`} />}>
                <MailIcon aria-hidden /> {t("Reply by email")}
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

/* =====================================================================
 * Widgets (home page blocks)
 * ===================================================================== */

/** Where a widget shows: one zone and its order there; a widget may have several. */
type WidgetPlacement = { widgetZoneId: number; displayOrder: number }
type WidgetRow = {
  id: number
  name: string
  widgetType: string
  widgetCategoryId: number | null
  widgetCategory: string | null
  placements: (WidgetPlacement & { widgetZone: string })[]
  editUrl: string
  publishStart: string | null
  publishEnd: string | null
}

/** A place where widgets show (GET /api/widget-zones). Themes declare the zones their views render. */
type WidgetZone = {
  id: number
  key: string
  /** Default name (English for standard zones, as declared by the theme otherwise). */
  name: string
  description: string | null
  /** Typed by an admin; shown as is. */
  customName: string | null
  customDescription: string | null
  page: string
  isStandard: boolean
  widgetCount: number
  themes: string[]
  /** null = unknown: the storefront has not published its themes' zones yet (it does at startup). */
  shownByCurrentTheme: boolean | null
}

/** Pages with widget zones, in display order. */
const ZONE_PAGES: Record<string, string> = { Home: t("Home page"), Category: t("Category page"), Product: t("Product page"), Cart: t("Cart"), Checkout: t("Payment"), AllPages: t("Every page") }
const pageRank = (page: string) => Object.keys(ZONE_PAGES).indexOf(page) + 1 || 99
const pageLabel = (page: string) => ZONE_PAGES[page] ?? page
/** Labels of the standard zones, by key, in the admin's language (the database keeps neutral English defaults). */
const STANDARD_ZONES: Record<string, { label: string; description: string }> = {
  "home-featured": { label: t("Top of home page"), description: t("Right below the header: hero banner, carousel.") },
  "home-main": { label: t("Middle of home page"), description: t("Main content of the home page.") },
  "home-after-main": { label: t("Bottom of home page"), description: t("After the main content of the home page.") },
  "category-top": { label: t("Top of category page"), description: t("Above the product list of every category.") },
  "category-bottom": { label: t("Bottom of category page"), description: t("Below the product list of every category.") },
  "product-after-details": { label: t("Below product details"), description: t("After the description and specifications, before related products.") },
  "cart-top": { label: t("Top of cart"), description: t("Above the cart items, e.g. a free-shipping notice.") },
  "cart-bottom": { label: t("Bottom of cart"), description: t("Below the cart, e.g. suggestions to add.") },
  "checkout-top": { label: t("Checkout top"), description: t("Above the delivery address and payment method, e.g. delivery times.") },
  "checkout-sidebar": { label: t("Next to the order summary"), description: t("Below the order summary while checking out, e.g. return policy, secure payment.") },
  "checkout-success": { label: t("Order placed page"), description: t("Below the thank-you message after an order is placed.") },
  "footer-top": { label: t("Above the footer"), description: t("Above the footer of every page.") },
}
/** Default label: translated for standard zones, as declared for theme zones. */
const defaultZoneName = (zone: WidgetZone) => STANDARD_ZONES[zone.key]?.label ?? zone.name
const defaultZoneDescription = (zone: WidgetZone) => STANDARD_ZONES[zone.key]?.description ?? zone.description ?? ""
/** What the admin sees: their own name if they set one, else the default. */
const zoneName = (zone: WidgetZone) => zone.customName || defaultZoneName(zone)
const zoneDescription = (zone: WidgetZone) => zone.customDescription || defaultZoneDescription(zone)
/** Page order, then standard zones in page order (STANDARD_ZONES, not their ids: later zones may sit higher up), then theme zones by id. */
const zoneRank = (zone: WidgetZone) => {
  const index = Object.keys(STANDARD_ZONES).indexOf(zone.key)
  return index < 0 ? 1000 + zone.id : index
}
const sortZones = (zones: WidgetZone[]) => [...zones].sort((a, b) => pageRank(a.page) - pageRank(b.page) || zoneRank(a) - zoneRank(b))
const useWidgetZones = () => useQuery({ queryKey: ["widget-zones"], queryFn: () => api<WidgetZone[]>("/api/widget-zones") })

/** Widget type id (from /api/widgets) -> API path and Vietnamese label. */
const WIDGET_TYPES: Record<string, { api: string; label: string; description: string; legacyEdit: string; multipart?: boolean }> = {
  HeroWidget: { api: "/api/hero-widgets", label: t("Top banner (hero)"), description: t("Large title, description, image and buttons, in place of the theme's built-in hero. Put it in Top of home page with the lowest order to show it at the very top."), legacyEdit: "widget-hero-edit", multipart: true },
  CarouselWidget: { api: "/api/carousel-widgets", label: t("Promotional image strip"), description: t("Several large images with a title and a button."), legacyEdit: "widget-carousel-edit", multipart: true },
  ProductWidget: { api: "/api/product-widgets", label: t("Automatic product list"), description: t("New, best-selling or discounted products, optionally filtered by category."), legacyEdit: "widget-product-edit" },
  SimpleProductWidget: { api: "/api/simple-product-widgets", label: t("Hand-picked products"), description: t("A list of products you pick."), legacyEdit: "widget-simple-product-edit" },
  CategoryWidget: { api: "/api/category-widgets", label: t("Featured categories"), description: t("A large image linking to a category."), legacyEdit: "widget-category-edit" },
  RichTextWidget: { api: "/api/rich-text-widgets", label: t("Free content"), description: t("Write anything in the editor (text, images, tables, links), with a title, width and highlighted background; shown in the theme's text styles."), legacyEdit: "widget-richtext-edit" },
  HtmlWidget: { api: "/api/html-widgets", label: t("Content block"), description: t("Custom content written in the editor."), legacyEdit: "widget-html-edit" },
  RecentlyViewedWidget: { api: "/api/recently-viewed-widgets", label: t("Recently viewed products"), description: t("Products the shopper viewed recently."), legacyEdit: "widget-recently-viewed-edit" },
  SpaceBarWidget: { api: "/api/spacebar-widgets", label: t("Promise strip"), description: t("A row of icons with short titles, e.g. fast delivery, returns."), legacyEdit: "widget-spacebar-edit", multipart: true },
}
/** Back-office widget groups ("Widget groups", /widget-categories). */
type WidgetCategory = { id: number; name: string; description: string | null; displayOrder: number; widgetCount: number }
const useWidgetCategories = () => useQuery({ queryKey: ["widget-categories"], queryFn: () => api<WidgetCategory[]>("/api/widget-categories") })
const NO_GROUP = "none"

/** Filters of the widget list (applied in the browser: the list is loaded whole). */
const WIDGET_FILTERS: FilterDef[] = [
  {
    key: "group",
    field: "group",
    label: t("Group"),
    type: "multi",
    load: async () => [
      ...(await api<WidgetCategory[]>("/api/widget-categories")).map((c) => ({ value: String(c.id), label: c.name })),
      { value: NO_GROUP, label: t("No group") },
    ],
  },
  {
    key: "zone",
    field: "zone",
    label: t("Position"),
    type: "multi",
    load: async () => sortZones(await api<WidgetZone[]>("/api/widget-zones")).map((z) => ({ value: String(z.id), label: `${pageLabel(z.page)} · ${zoneName(z)}` })),
  },
  {
    key: "type",
    field: "type",
    label: t("Type"),
    type: "multi",
    options: Object.entries(WIDGET_TYPES).map(([value, spec]) => ({ value, label: spec.label })),
  },
]

const typeFromEditUrl = (url: string) => Object.entries(WIDGET_TYPES).find(([, t]) => t.legacyEdit === url)?.[0]


export function WidgetListPage() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [picking, setPicking] = useState(false)
  const query = useQuery({ queryKey: ["widgets"], queryFn: () => api<WidgetRow[]>("/api/widget-instances") })
  const zones = useWidgetZones()
  const remove = useMutation({
    mutationFn: (w: WidgetRow) => api(`/api/widget-instances/${w.id}`, { method: "DELETE" }),
    onSuccess: (_, w) => {
      toast.success(t("Deleted “{0}”", [w.name]))
      queryClient.invalidateQueries({ queryKey: ["widgets"] })
      queryClient.invalidateQueries({ queryKey: ["widget-categories"] })
      queryClient.invalidateQueries({ queryKey: ["widget-zones"] })
    },
  })
  const zoneById = useMemo(() => new Map((zones.data ?? []).map((z) => [z.id, z])), [zones.data])
  const filters = useUrlFilters(WIDGET_FILTERS)
  const pick = (key: string) => (filters.values[key] ? new Set(filters.values[key].split(",")) : null)
  const groups = pick("group")
  const zoneIds = pick("zone")
  const types = pick("type")
  // Placements in page order; widgets by their first placement, then its order.
  const rows = useMemo(() => {
    const order = new Map(sortZones(zones.data ?? []).map((z, i) => [z.id, i]))
    const rank = (p: WidgetPlacement) => (order.get(p.widgetZoneId) ?? 999) * 100000 + p.displayOrder
    const first = (w: WidgetRow) => (w.placements.length ? rank(w.placements[0]) : Number.MAX_SAFE_INTEGER)
    return [...(query.data ?? [])]
      .filter((w) => !groups || groups.has(w.widgetCategoryId ? String(w.widgetCategoryId) : NO_GROUP))
      .filter((w) => !zoneIds || w.placements.some((p) => zoneIds.has(String(p.widgetZoneId))))
      .filter((w) => !types || types.has(typeFromEditUrl(w.editUrl) ?? ""))
      .map((w) => ({ ...w, placements: [...w.placements].sort((a, b) => rank(a) - rank(b)) }))
      .sort((a, b) => first(a) - first(b))
    // The filter sets come from the URL string, which is the real dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query.data, zones.data, filters.values.group, filters.values.zone, filters.values.type])
  const placementLabel = (p: WidgetRow["placements"][number]) => {
    const zone = zoneById.get(p.widgetZoneId)
    return zone ? `${pageLabel(zone.page)} · ${zoneName(zone)}` : p.widgetZone
  }
  const zoneCell = (w: WidgetRow) => (
    <ul className="grid gap-0.5">
      {w.placements.map((p) => (
        <li key={p.widgetZoneId} className="flex gap-2">
          <span>{placementLabel(p)}</span>
          <span className="text-muted-foreground tabular-nums">#{p.displayOrder}</span>
        </li>
      ))}
    </ul>
  )
  return (
    <>
      <PageHeader
        title="Widget"
        description={t("Blocks shown on the store (home, categories, products, cart, footer), sorted by zone and order.")}
        actions={
          <>
            <Button variant="outline" render={<Link to="/widget-zones" />}>
              {t("Widget zones")}
            </Button>
            <Button onClick={() => setPicking(true)}>
              <PlusIcon aria-hidden /> {t("Add block")}
            </Button>
          </>
        }
      />
      <div className="mb-4">
        <FilterBar defs={WIDGET_FILTERS} filters={filters} />
      </div>
      {query.error ? (
        <ErrorState error={query.error} />
      ) : (
        <DataTable
          caption="Widget"
          rows={rows}
          isLoading={query.isLoading}
          getRowKey={(w) => w.id}
          rowHref={(w) => {
            const type = typeFromEditUrl(w.editUrl)
            return type ? `/widgets/${type}/${w.id}` : undefined
          }}
          empty={<EmptyState title={t("The store has no blocks yet")} action={<Button onClick={() => setPicking(true)}>{t("Add block")}</Button>} />}
          columns={[
            {
              key: "name", sortValue: (w) => w.name,
              header: t("Name"),
              cell: (w) => {
                const type = typeFromEditUrl(w.editUrl)
                return type ? (
                  <Link className="font-medium hover:underline" to={`/widgets/${type}/${w.id}`}>
                    {w.name}
                  </Link>
                ) : (
                  <span className="font-medium">{w.name}</span>
                )
              },
            },
            { key: "type", sortValue: (w) => WIDGET_TYPES[typeFromEditUrl(w.editUrl) ?? ""]?.label ?? w.widgetType, header: t("Type"), cell: (w) => WIDGET_TYPES[typeFromEditUrl(w.editUrl) ?? ""]?.label ?? w.widgetType },
            {
              key: "group",
              sortValue: (w) => w.widgetCategory ?? "",
              header: t("Group"),
              cell: (w) => (w.widgetCategory ? <Badge variant="outline">{w.widgetCategory}</Badge> : <span className="text-muted-foreground">—</span>),
            },
            { key: "zone", header: t("Zones (order)"), cell: zoneCell },
            {
              key: "publish",
              header: t("Visibility"),
              cell: (w) => {
                const now = Date.now()
                const live = w.publishStart && new Date(w.publishStart).getTime() <= now && (!w.publishEnd || new Date(w.publishEnd).getTime() > now)
                return live ? <StatusDot tone="green">{t("Shown")}</StatusDot> : w.publishStart ? <StatusDot tone="amber">{t("Expired or not started yet")}</StatusDot> : <StatusDot tone="grey">{t("Draft")}</StatusDot>
              },
            },
            {
              key: "actions",
              header: <span className="sr-only">{t("Actions")}</span>,
              className: "w-24 text-right",
              cell: (w) => {
                const type = typeFromEditUrl(w.editUrl)
                return (
                  <div className="flex justify-end gap-1">
                    {type ? (
                      <Button variant="ghost" size="icon-sm" aria-label={t("Edit {0}", [w.name])} onClick={() => navigate(`/widgets/${type}/${w.id}`)}>
                        <PencilIcon />
                      </Button>
                    ) : null}
                    <ConfirmAction
                      trigger={
                        <Button variant="ghost" size="icon-sm" aria-label={t("Delete {0}", [w.name])} className="text-destructive hover:text-destructive">
                          <Trash2Icon />
                        </Button>
                      }
                      title={t("Delete “{0}”?", [w.name])}
                      description={t("The block will disappear from the home page.")}
                      confirmLabel={t("Delete")}
                      onConfirm={() => remove.mutateAsync(w)}
                    />
                  </div>
                )
              },
            },
          ]}
        />
      )}
      <Dialog open={picking} onOpenChange={setPicking}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader className={dialogHeaderBar}>
            <DialogTitle>{t("Choose block type")}</DialogTitle>
            <DialogDescription>{t("Each type shows one kind of content; you pick where it goes in the form.")}</DialogDescription>
          </DialogHeader>
          <ul className="grid gap-2 sm:grid-cols-2">
            {Object.entries(WIDGET_TYPES).map(([id, t]) => (
              <li key={id}>
                <Item variant="outline" className="h-full" render={<Link to={`/widgets/${id}/new`} />}>
                  <ItemContent>
                    <ItemTitle>{t.label}</ItemTitle>
                    <ItemDescription>{t.description}</ItemDescription>
                  </ItemContent>
                </Item>
              </li>
            ))}
          </ul>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>{t("Close")}</DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

type CarouselItem = { image: string | null; imageUrl: string | null; caption: string; subCaption: string; linkText: string; targetUrl: string; uploadImage?: File | null }
type SpaceBarItem = { iconHtml: string; title: string; description: string; image: string | null; imageUrl: string | null; uploadImage?: File | null }
type HeroButton = { text: string; url: string }

type WidgetForm = {
  id: number
  name: string
  placements: WidgetPlacement[]
  widgetCategoryId: number | null
  publishStart: string | null
  publishEnd: string | null
  // per type
  items?: (CarouselItem | SpaceBarItem)[]
  htmlContent?: string
  itemCount?: number
  setting?: { numberOfProducts?: number; categoryId?: number | null; orderBy?: string; featuredOnly?: boolean; products?: ProductLink[] }
  settings?: { categoryId: number | null }
  // HeroWidget
  kicker?: string | null
  title?: string | null
  description?: string | null
  image?: string | null
  imageUrl?: string | null
  uploadImage?: File | null
  removeImage?: boolean
  buttons?: HeroButton[]
  // RichTextWidget (+ htmlContent)
  showTitle?: boolean
  width?: "narrow" | "wide"
  align?: "left" | "center"
  highlight?: boolean
}

function defaultsFor(type: string): WidgetForm {
  const base: WidgetForm = { id: 0, name: "", placements: [], widgetCategoryId: null, publishStart: new Date().toISOString(), publishEnd: null }
  switch (type) {
    case "HeroWidget":
      return { ...base, kicker: "", title: "", description: "", image: null, imageUrl: null, removeImage: false, buttons: [{ text: "", url: "" }] }
    case "CarouselWidget":
      return { ...base, items: [] }
    case "SpaceBarWidget":
      return { ...base, items: [] }
    case "HtmlWidget":
      return { ...base, htmlContent: "" }
    case "RichTextWidget":
      return { ...base, htmlContent: "", showTitle: false, width: "narrow", align: "left", highlight: false }
    case "RecentlyViewedWidget":
      return { ...base, itemCount: 4 }
    case "ProductWidget":
      return { ...base, setting: { numberOfProducts: 8, categoryId: null, orderBy: "Newest", featuredOnly: false } }
    case "SimpleProductWidget":
      return { ...base, setting: { products: [] } }
    case "CategoryWidget":
      return { ...base, settings: { categoryId: null } }
    default:
      return base
  }
}

function ImageSlot({ url, file, onPick, label }: { url: string | null; file?: File | null; onPick: (f: File) => void; label: string }) {
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file])
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview)
  }, [preview])
  const id = useMemo(() => `img-${Math.random().toString(36).slice(2)}`, [])
  const src = preview ?? url
  return (
    <label htmlFor={id} className="grid aspect-video w-40 shrink-0 cursor-pointer place-items-center overflow-hidden rounded-lg border border-dashed bg-muted/40 hover:border-primary">
      {src ? <img src={src} alt="" className="size-full object-cover" /> : <span className="flex flex-col items-center gap-1 text-xs text-muted-foreground"><ImagePlusIcon className="size-5" aria-hidden /> {t("Choose image")}</span>}
      <span className="sr-only">{label}</span>
      <input id={id} type="file" accept="image/png,image/jpeg,image/gif,image/webp" className="sr-only" onChange={(e) => e.target.files?.[0] && onPick(e.target.files[0])} />
    </label>
  )
}

export function WidgetFormPage() {
  const { type = "", id } = useParams()
  const spec = WIDGET_TYPES[type]
  const isNew = !id || id === "new"
  const { close } = useRouteDialog()
  const queryClient = useQueryClient()
  const zones = useWidgetZones()
  const widgetGroups = useWidgetCategories()
  const categories = useQuery({ queryKey: ["categories"], queryFn: () => api<{ id: number; name: string }[]>("/api/categories"), enabled: type === "ProductWidget" || type === "CategoryWidget" })
  const orderBys = useQuery({ queryKey: ["widget-orderby"], queryFn: () => api<{ id: string; name: string }[]>("/api/product-widgets/available-orderby"), enabled: type === "ProductWidget" })
  const detail = useQuery({ queryKey: ["widgets", type, id], queryFn: () => api<WidgetForm>(`${spec.api}/${id}`), enabled: !!spec && !isNew })
  const [form, setForm] = useState<WidgetForm>(() => defaultsFor(type))
  const [errors, setErrors] = useState<Record<string, string>>({})

  useEffect(() => {
    if (detail.data) setForm({ ...defaultsFor(type), ...detail.data })
  }, [detail.data, type])
  useEffect(() => {
    // A new form starts in the usual zone of its type; runs when the zones load, so removing every zone afterwards
    // stays possible (the form then asks for one).
    if (isNew && zones.data?.length) {
      const key = type === "CarouselWidget" || type === "HeroWidget" ? "home-featured" : "home-main"
      const zoneId = (zones.data.find((z) => z.key === key) ?? zones.data[0]).id
      setForm((f) => (f.placements.length ? f : { ...f, placements: [{ widgetZoneId: zoneId, displayOrder: 0 }] }))
    }
  }, [zones.data, isNew, type])

  const set = <K extends keyof WidgetForm>(key: K, value: WidgetForm[K]) => setForm((f) => ({ ...f, [key]: value }))
  const setItem = (index: number, patch: Partial<CarouselItem & SpaceBarItem>) => set("items", (form.items ?? []).map((it, i) => (i === index ? { ...it, ...patch } : it)) as WidgetForm["items"])

  const save = useMutation({
    mutationFn: () => {
      const body = { ...form, numberOfItems: form.items?.length ?? 0 }
      const url = isNew ? spec.api : `${spec.api}/${id}`
      const method = isNew ? "POST" : "PUT"
      return spec.multipart ? api(url, { method, form: toFormData(body as Record<string, unknown>) }) : api(url, { method, json: body })
    },
    onSuccess: () => {
      toast.success(isNew ? t("Added the block “{0}”", [form.name]) : t("Saved the block “{0}”", [form.name]))
      queryClient.invalidateQueries({ queryKey: ["widgets"] })
      queryClient.invalidateQueries({ queryKey: ["widget-categories"] })
      close()
    },
  })

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const next: Record<string, string> = {}
    if (!form.name.trim()) next.name = t("Enter the block name.")
    if (!form.placements.length || form.placements.some((p) => !p.widgetZoneId)) next.placements = t("Pick at least one zone.")
    if (type === "CarouselWidget") {
      if (!form.items?.length) next.items = t("Add at least one image.")
      else if ((form.items as CarouselItem[]).some((it) => !it.image && !it.uploadImage)) next.items = t("Every item needs an image.")
    }
    if (type === "HeroWidget") {
      if (!form.title?.trim()) next.title = t("Enter the title.")
      if ((form.buttons ?? []).some((b) => !!b.text.trim() !== !!b.url.trim())) next.buttons = t("Each button needs both a label and a link.")
    }
    if (type === "RichTextWidget" && !(form.htmlContent ?? "").replace(/<[^>]*>|&nbsp;|\s/g, "") && !/<(img|table|hr)\b/i.test(form.htmlContent ?? ""))
      next.htmlContent = t("Enter the content.")
    if (type === "CategoryWidget" && !form.settings?.categoryId) next.category = t("Choose a category.")
    setErrors(next)
    if (!Object.keys(next).length) save.mutate()
  }

  const zonesByPage = new Map<string, WidgetZone[]>()
  for (const z of sortZones(zones.data ?? [])) zonesByPage.set(z.page, [...(zonesByPage.get(z.page) ?? []), z])
  const zoneGroups = [...zonesByPage].map(([page, list]) => ({
    label: pageLabel(page),
    options: list.map((z) => ({
      value: z.id,
      label: z.shownByCurrentTheme === false ? t("{0} (not shown by the current theme)", [zoneName(z)]) : zoneName(z),
      selectedLabel: `${pageLabel(z.page)} · ${zoneName(z)}`,
    })),
  }))
  const zoneHint = (zoneId: number) => {
    const zone = zones.data?.find((z) => z.id === zoneId)
    if (!zone) return undefined
    return zone.shownByCurrentTheme === false
      ? t("The current theme has no such zone; the Next.js storefront still shows the standard zones.")
      : zoneDescription(zone) || undefined
  }
  const setPlacement = (index: number, patch: Partial<WidgetPlacement>) =>
    set("placements", form.placements.map((p, i) => (i === index ? { ...p, ...patch } : p)))
  // Each zone once: a row offers the zones not picked by the other rows.
  const groupsFor = (index: number) => {
    const taken = new Set(form.placements.filter((_, i) => i !== index).map((p) => p.widgetZoneId))
    return zoneGroups.map((g) => ({ ...g, options: g.options.filter((o) => !taken.has(o.value)) })).filter((g) => g.options.length)
  }
  const freeZone = sortZones(zones.data ?? []).find((z) => !form.placements.some((p) => p.widgetZoneId === z.id))

  if (!spec) return <DialogLoading title={t("Block not found")} error={new Error(t("The block type does not exist."))} />
  if (!isNew && !detail.data) return <DialogLoading title={t("Edit home page block")} error={detail.error} />

  let body: ReactNode = null
  if (type === "HeroWidget") {
    const buttons = form.buttons ?? []
    const setButton = (index: number, patch: Partial<HeroButton>) => set("buttons", buttons.map((b, i) => (i === index ? { ...b, ...patch } : b)))
    body = (
      <>
        <Section title={t("Content")} description={t("Text shown on the home page. Translate it into other languages under “Translate UI”.")}>
          <Field label={t("Small line above")} htmlFor="h-kicker" hint={t("For example the store name or the season. May be left empty.")}>
            <Input id="h-kicker" value={form.kicker ?? ""} onChange={(e) => set("kicker", e.target.value)} />
          </Field>
          <Field label={t("Title")} htmlFor="h-title" required error={errors.title}>
            <Input id="h-title" value={form.title ?? ""} onChange={(e) => set("title", e.target.value)} />
          </Field>
          <Field label={t("Description")} htmlFor="h-desc">
            <Textarea id="h-desc" rows={3} value={form.description ?? ""} onChange={(e) => set("description", e.target.value)} />
          </Field>
        </Section>
        <Section title={t("Image")} description={t("Landscape images around 4:3 look best. Without an image the text takes the full width.")}>
          <div className="flex flex-wrap items-end gap-3">
            <ImageSlot
              url={form.removeImage ? null : form.imageUrl ?? null}
              file={form.uploadImage}
              label={t("Banner image")}
              onPick={(f) => setForm((prev) => ({ ...prev, uploadImage: f, removeImage: false }))}
            />
            {form.uploadImage || (form.imageUrl && !form.removeImage) ? (
              <Button type="button" variant="outline" size="sm" onClick={() => setForm((prev) => ({ ...prev, uploadImage: null, removeImage: !!prev.imageUrl }))}>
                <Trash2Icon aria-hidden /> {t("Remove image")}
              </Button>
            ) : null}
          </div>
        </Section>
        <Section title={t("Buttons")} description={t("The first button is the main one. Store links look like /thoi-trang-nu or /search?query=.")}>
          {buttons.map((b, index) => (
            <div key={index} className="flex flex-wrap items-start gap-3 rounded-lg border p-3">
              <div className="grid min-w-64 flex-1 gap-3 sm:grid-cols-2">
                <Field label={t("Button text")} htmlFor={`h-btn-text-${index}`}>
                  <Input id={`h-btn-text-${index}`} value={b.text} onChange={(e) => setButton(index, { text: e.target.value })} />
                </Field>
                <Field label={t("Link on click")} htmlFor={`h-btn-url-${index}`}>
                  <Input id={`h-btn-url-${index}`} placeholder="/search?query=" value={b.url} onChange={(e) => setButton(index, { url: e.target.value })} />
                </Field>
              </div>
              <Button type="button" variant="ghost" size="icon-sm" className="text-destructive hover:text-destructive" aria-label={t("Delete button {0}", [index + 1])} onClick={() => set("buttons", buttons.filter((_, i) => i !== index))}>
                <Trash2Icon />
              </Button>
            </div>
          ))}
          {errors.buttons ? <FieldError>{errors.buttons}</FieldError> : null}
          {buttons.length < 3 ? (
            <div>
              <Button type="button" variant="outline" size="sm" onClick={() => set("buttons", [...buttons, { text: "", url: "" }])}>
                <PlusIcon aria-hidden /> {t("Add button")}
              </Button>
            </div>
          ) : null}
        </Section>
      </>
    )
  } else if (type === "CarouselWidget") {
    const items = (form.items ?? []) as CarouselItem[]
    body = (
      <Section title={t("Images in the strip")} description={t("Landscape images around 16:9 look best.")}>
        {items.map((it, index) => (
          <div key={index} className="flex flex-wrap gap-4 rounded-lg border p-3">
            <ImageSlot url={it.imageUrl} file={it.uploadImage} label={t("Image of item {0}", [index + 1])} onPick={(f) => setItem(index, { uploadImage: f })} />
            <div className="grid min-w-64 flex-1 gap-3 sm:grid-cols-2">
              <Field label={t("Title")} htmlFor={`c-cap-${index}`}>
                <Input id={`c-cap-${index}`} value={it.caption ?? ""} onChange={(e) => setItem(index, { caption: e.target.value })} />
              </Field>
              <Field label={t("Subtitle")} htmlFor={`c-sub-${index}`}>
                <Input id={`c-sub-${index}`} value={it.subCaption ?? ""} onChange={(e) => setItem(index, { subCaption: e.target.value })} />
              </Field>
              <Field label={t("Button text")} htmlFor={`c-link-${index}`}>
                <Input id={`c-link-${index}`} value={it.linkText ?? ""} onChange={(e) => setItem(index, { linkText: e.target.value })} />
              </Field>
              <Field label={t("Link on click")} htmlFor={`c-url-${index}`}>
                <Input id={`c-url-${index}`} placeholder="/trai-cay" value={it.targetUrl ?? ""} onChange={(e) => setItem(index, { targetUrl: e.target.value })} />
              </Field>
            </div>
            <Button type="button" variant="ghost" size="icon-sm" className="text-destructive hover:text-destructive" aria-label={t("Delete item {0}", [index + 1])} onClick={() => set("items", items.filter((_, i) => i !== index))}>
              <Trash2Icon />
            </Button>
          </div>
        ))}
        {errors.items ? <FieldError>{errors.items}</FieldError> : null}
        <div>
          <Button type="button" variant="outline" size="sm" onClick={() => set("items", [...items, { image: null, imageUrl: null, caption: "", subCaption: "", linkText: "", targetUrl: "" }])}>
            <PlusIcon aria-hidden /> {t("Add image")}
          </Button>
        </div>
      </Section>
    )
  } else if (type === "SpaceBarWidget") {
    const items = (form.items ?? []) as SpaceBarItem[]
    body = (
      <Section title={t("Items")} description={t("Each item has an icon (small image or icon code), a title and a short description.")}>
        {items.map((it, index) => (
          <div key={index} className="flex flex-wrap gap-4 rounded-lg border p-3">
            <ImageSlot url={it.imageUrl} file={it.uploadImage} label={t("Image of item {0}", [index + 1])} onPick={(f) => setItem(index, { uploadImage: f })} />
            <div className="grid min-w-64 flex-1 gap-3 sm:grid-cols-2">
              <Field label={t("Title")} htmlFor={`s-title-${index}`}>
                <Input id={`s-title-${index}`} value={it.title ?? ""} onChange={(e) => setItem(index, { title: e.target.value })} />
              </Field>
              <Field label={t("Icon code (HTML)")} htmlFor={`s-icon-${index}`} hint={t("For example <i class=\"fa fa-truck\"></i>")}>
                <Input id={`s-icon-${index}`} className="font-mono text-xs" value={it.iconHtml ?? ""} onChange={(e) => setItem(index, { iconHtml: e.target.value })} />
              </Field>
              <Field label={t("Description")} htmlFor={`s-desc-${index}`} className="sm:col-span-2">
                <Input id={`s-desc-${index}`} value={it.description ?? ""} onChange={(e) => setItem(index, { description: e.target.value })} />
              </Field>
            </div>
            <Button type="button" variant="ghost" size="icon-sm" className="text-destructive hover:text-destructive" aria-label={t("Delete item {0}", [index + 1])} onClick={() => set("items", items.filter((_, i) => i !== index))}>
              <Trash2Icon />
            </Button>
          </div>
        ))}
        <div>
          <Button type="button" variant="outline" size="sm" onClick={() => set("items", [...items, { iconHtml: "", title: "", description: "", image: null, imageUrl: null }])}>
            <PlusIcon aria-hidden /> {t("Add item")}
          </Button>
        </div>
      </Section>
    )
  } else if (type === "HtmlWidget") {
    body = (
      <Section title={t("Content")}>
        <RichTextEditor id="w-html" mediaSource="widgets" minHeight="16rem" value={form.htmlContent ?? ""} onChange={(v) => set("htmlContent", v)} />
      </Section>
    )
  } else if (type === "RichTextWidget") {
    body = (
      <>
        <Section title={t("Content")}>
          <RichTextEditor id="w-rich" mediaSource="widgets" minHeight="20rem" value={form.htmlContent ?? ""} onChange={(v) => set("htmlContent", v)} />
          {errors.htmlContent && <FieldError>{errors.htmlContent}</FieldError>}
        </Section>
        <Section title={t("Layout")} description={t("The content uses the storefront theme's text styles.")}>
          <SwitchField id="w-show-title" label={t("Show title")} description={t("Use the block name as a heading above the content.")} checked={!!form.showTitle} onCheckedChange={(v) => set("showTitle", v)} />
          <Field label={t("Width")} htmlFor="w-width">
            <SelectInput
              id="w-width"
              className="w-full"
              value={form.width ?? "narrow"}
              onValueChange={(value) => set("width", value === "wide" ? "wide" : "narrow")}
              options={[
                { value: "narrow", label: t("Reading width (centred column)") },
                { value: "wide", label: t("Full page width") },
              ]}
            />
          </Field>
          <Field label={t("Text alignment")} htmlFor="w-align">
            <SelectInput
              id="w-align"
              className="w-full"
              value={form.align ?? "left"}
              onValueChange={(value) => set("align", value === "center" ? "center" : "left")}
              options={[
                { value: "left", label: t("Left") },
                { value: "center", label: t("Centre") },
              ]}
            />
          </Field>
          <SwitchField id="w-highlight" label={t("Highlighted background")} description={t("Put the content in a box with the theme's background colour.")} checked={!!form.highlight} onCheckedChange={(v) => set("highlight", v)} />
        </Section>
      </>
    )
  } else if (type === "RecentlyViewedWidget") {
    body = (
      <Section title={t("Settings")}>
        <Field label={t("Products shown")} htmlFor="w-count">
          <NumberInput id="w-count" decimals={0} min={1} max={24} className="w-32" value={form.itemCount ?? 4} onValueChange={(v) => set("itemCount", v ?? 4)} />
        </Field>
      </Section>
    )
  } else if (type === "ProductWidget") {
    const s = form.setting ?? {}
    body = (
      <Section title={t("How products are chosen")}>
        <Field label={t("Number of products")} htmlFor="w-num">
          <NumberInput id="w-num" decimals={0} min={1} max={48} value={s.numberOfProducts ?? 8} onValueChange={(v) => set("setting", { ...s, numberOfProducts: v ?? 8 })} />
        </Field>
        <Field label={t("Sort by")} htmlFor="w-order">
          <SelectInput
            id="w-order"
            className="w-full"
            value={s.orderBy ?? "Newest"}
            onValueChange={(value) => set("setting", { ...s, orderBy: value })}
            options={(orderBys.data ?? [{ id: "Newest", name: "Newest" }]).map((o) => ({
              value: o.id,
              label: { Newest: t("Newest"), BestSelling: t("Best sellers"), Discount: t("Discounted") }[o.id] ?? o.name,
            }))}
          />
        </Field>
        <Field label={t("Within category only")} htmlFor="w-cat">
          <SelectInput
            id="w-cat"
            className="w-full"
            value={s.categoryId}
            onValueChange={(value) => set("setting", { ...s, categoryId: value ? Number(value) : null })}
            clearLabel={t("All categories")}
            options={(categories.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
          />
        </Field>
        <SwitchField id="w-featured" label={t("Featured products only")} checked={!!s.featuredOnly} onCheckedChange={(v) => set("setting", { ...s, featuredOnly: v })} />
      </Section>
    )
  } else if (type === "SimpleProductWidget") {
    const s = form.setting ?? {}
    body = (
      <Section title={t("Products")}>
        <ProductPicker label={t("Find products for the block")} value={s.products ?? []} onChange={(products) => set("setting", { ...s, products })} />
      </Section>
    )
  } else if (type === "CategoryWidget") {
    body = (
      <Section title={t("Category")}>
        <Field label={t("Categories shown")} htmlFor="w-category" required error={errors.category}>
          <SelectInput
            id="w-category"
            className="w-full"
            value={form.settings?.categoryId}
            onValueChange={(value) => set("settings", { categoryId: value ? Number(value) : null })}
            placeholder={t("— Choose a category —")}
            options={(categories.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
          />
        </Field>
      </Section>
    )
  }

  return (
    <DialogForm
      title={isNew ? t("Add {0}", [spec.label.toLowerCase()]) : form.name}
      description={spec.description}
      onSubmit={submit}
      submitting={save.isPending}
      submitLabel={isNew ? t("Add block") : t("Save changes")}
      extra={
        isNew ? undefined : (
          <Button variant="outline" render={<Link to={`/translations/widget/${id}?back=${encodeURIComponent(`/widgets/${type}/${id}`)}`} />}>
            <LanguagesIcon aria-hidden /> {t("Translations")}
          </Button>
        )
      }
    >
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="grid min-w-0 content-start gap-6">{body}</div>
        <div className="grid min-w-0 content-start gap-6">
        <Section title={t("Visibility")} className="content-start">
          <Field label={t("Block name")} htmlFor="w-name" required error={errors.name} hint={t("Shown as the title of product and category blocks.")}>
            <Input id="w-name" value={form.name} onChange={(e) => set("name", e.target.value)} />
          </Field>
          <Field label={t("Group")} htmlFor="w-group" hint={widgetGroups.data?.length ? undefined : t("Create groups under Content > Widget groups.")}>
            <SelectInput
              id="w-group"
              className="w-full"
              value={form.widgetCategoryId}
              onValueChange={(value) => set("widgetCategoryId", value ? Number(value) : null)}
              clearLabel={t("No group")}
              options={(widgetGroups.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
            />
          </Field>
          <Field label={t("Show from")} htmlFor="w-start" hint={t("Leave empty to save as a draft.")}>
            <DateTimePicker id="w-start" value={form.publishStart} onChange={(v) => set("publishStart", v)} />
          </Field>
          <Field label={t("Show until")} htmlFor="w-end">
            <DateTimePicker id="w-end" value={form.publishEnd} defaultTime="23:59" onChange={(v) => set("publishEnd", v)} />
          </Field>
        </Section>
        <Section
          title={t("Placements")}
          description={t("A block can show in several zones with the same content. Order: lower numbers show first within a zone.")}
          className="content-start"
        >
          {form.placements.map((p, i) => (
            <div key={i} className="grid min-w-0 gap-1.5">
              <div className="flex min-w-0 items-center gap-2">
                <div className="min-w-0 flex-1">
                  <SelectInput
                    id={`w-zone-${i}`}
                    aria-label={t("Zone {0}", [i + 1])}
                    className="w-full"
                    value={p.widgetZoneId || null}
                    onValueChange={(value) => setPlacement(i, { widgetZoneId: value ? Number(value) : 0 })}
                    placeholder={t("— Choose a position —")}
                    groups={groupsFor(i)}
                  />
                </div>
                <NumberInput
                  aria-label={t("Order in zone {0}", [i + 1])}
                  decimals={0}
                  allowNegative
                  className="w-16 shrink-0"
                  value={p.displayOrder}
                  onValueChange={(v) => setPlacement(i, { displayOrder: v ?? 0 })}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t("Remove zone {0}", [i + 1])}
                  onClick={() => set("placements", form.placements.filter((_, j) => j !== i))}
                >
                  <XIcon aria-hidden />
                </Button>
              </div>
              {zoneHint(p.widgetZoneId) && <p className="text-muted-foreground text-xs">{zoneHint(p.widgetZoneId)}</p>}
            </div>
          ))}
          {errors.placements && <FieldError>{errors.placements}</FieldError>}
          <div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!freeZone}
              onClick={() => set("placements", [...form.placements, { widgetZoneId: freeZone!.id, displayOrder: 0 }])}
            >
              <PlusIcon aria-hidden /> {t("Add zone")}
            </Button>
          </div>
        </Section>
        </div>
      </div>
    </DialogForm>
  )
}

/* =====================================================================
 * Widget zones (where widgets show)
 * ===================================================================== */

export function WidgetZoneListPage() {
  const zones = useWidgetZones()
  const rows = useMemo(() => sortZones(zones.data ?? []), [zones.data])
  return (
    <>
      <PageHeader
        title={t("Widget zones")}
        description={t("Places on the store where widgets can go. Themes declare the zones they show; the Next.js storefront shows every standard zone. You can give zones a name and description of your own.")}
        actions={
          <Button variant="outline" render={<Link to="/widgets" />}>
            {t("Widget list")}
          </Button>
        }
      />
      {zones.error ? (
        <ErrorState error={zones.error} />
      ) : (
        <DataTable
          caption={t("Widget zones")}
          rows={rows}
          isLoading={zones.isLoading}
          getRowKey={(z) => z.id}
          rowHref={(z) => `/widget-zones/${z.id}`}
          empty={<EmptyState title={t("No zones yet")} />}
          columns={[
            {
              key: "name",
              sortValue: (z) => zoneName(z),
              header: t("Name"),
              cell: (z) => (
                <div className="grid">
                  <Link className="font-medium hover:underline" to={`/widget-zones/${z.id}`}>
                    {zoneName(z)}
                  </Link>
                  {zoneDescription(z) ? <span className="text-muted-foreground">{zoneDescription(z)}</span> : null}
                </div>
              ),
            },
            { key: "page", sortValue: (z) => pageRank(z.page), header: t("Page"), cell: (z) => pageLabel(z.page) },
            { key: "key", sortValue: (z) => z.key, header: t("Code"), cell: (z) => <code className="text-xs">{z.key}</code> },
            { key: "count", sortValue: (z) => z.widgetCount, header: "Widget", className: "text-right", cell: (z) => z.widgetCount },
            {
              key: "current",
              sortValue: (z) => (z.shownByCurrentTheme ? 0 : z.shownByCurrentTheme === null ? 1 : 2),
              header: t("Current theme"),
              cell: (z) =>
                z.shownByCurrentTheme === null ? (
                  <StatusDot tone="grey">{t("Unknown (storefront not started yet)")}</StatusDot>
                ) : z.shownByCurrentTheme ? (
                  <StatusDot tone="green">{t("Shown")}</StatusDot>
                ) : (
                  <StatusDot tone="amber">{t("Not shown")}</StatusDot>
                ),
            },
            { key: "themes", header: t("Themes with this zone"), cell: (z) => (z.themes.length ? z.themes.join(", ") : "—") },
          ]}
        />
      )}
    </>
  )
}

export function WidgetZoneFormPage() {
  const { id } = useParams()
  const { close } = useRouteDialog()
  const queryClient = useQueryClient()
  const zones = useWidgetZones()
  const zone = zones.data?.find((z) => String(z.id) === id)
  const [draft, setDraft] = useState<{ customName: string; customDescription: string } | null>(null)
  const value = draft ?? { customName: zone?.customName ?? "", customDescription: zone?.customDescription ?? "" }

  const save = useMutation({
    mutationFn: () =>
      api(`/api/widget-zones/${id}`, { method: "PUT", json: { customName: value.customName.trim() || null, customDescription: value.customDescription.trim() || null } }),
    onSuccess: () => {
      toast.success(t("Saved zone “{0}”", [value.customName.trim() || (zone ? defaultZoneName(zone) : "")]))
      queryClient.invalidateQueries({ queryKey: ["widget-zones"] })
      queryClient.invalidateQueries({ queryKey: ["widgets"] })
      queryClient.invalidateQueries({ queryKey: ["widget-categories"] })
      close()
    },
  })

  if (!zone) return <DialogLoading title={t("Edit widget zone")} error={zones.error ?? (zones.data ? new Error(t("Zone not found.")) : undefined)} />

  return (
    <DialogForm
      title={zoneName(zone)}
      description={t("Key {0} is used by the themes, so it cannot be changed.", [zone.key])}
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        save.mutate()
      }}
      submitting={save.isPending}
      submitLabel={t("Save changes")}
    >
      <Section title={t("Information")}>
        <Field label={t("Custom name")} htmlFor="z-name" hint={t("Leave empty to use the default name: {0}", [defaultZoneName(zone)])}>
          <Input id="z-name" placeholder={defaultZoneName(zone)} value={value.customName} onChange={(e) => setDraft({ ...value, customName: e.target.value })} />
        </Field>
        <Field label={t("Custom description")} htmlFor="z-desc" hint={t("Leave empty to use the default description.")}>
          <Textarea id="z-desc" rows={3} placeholder={defaultZoneDescription(zone)} value={value.customDescription} onChange={(e) => setDraft({ ...value, customDescription: e.target.value })} />
        </Field>
        <Field label={t("Page")}>
          <span>{pageLabel(zone.page)}</span>
        </Field>
        <Field label={t("Themes with this zone")}>
          <span>{zone.themes.length ? zone.themes.join(", ") : t("None (widgets here only show on the Next.js storefront, if it is a standard zone)")}</span>
        </Field>
      </Section>
    </DialogForm>
  )
}

/* =====================================================================
 * Menus (storefront footer menus)
 * ===================================================================== */

type MenuItem = { id: number; parentId: number | null; entityId: number | null; name: string; customLink: string | null; displayOrder: number }
type Menu = { id: number; name: string; isPublished: boolean; isSystem?: boolean; items: MenuItem[] }
type Entity = { id: number; name: string; slug: string; entityTypeId: string }

const ENTITY_LABEL: Record<string, string> = { Category: t("Category"), Page: t("Content pages"), PageCategory: t("Page categories"), Brand: t("Brands"), NewsCategory: t("News category") }

export function MenuListPage() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const query = useQuery({ queryKey: ["menus"], queryFn: () => api<Menu[]>("/api/menus") })
  const [name, setName] = useState("")
  const create = useMutation({
    mutationFn: () => api<{ id: number }>("/api/menus", { method: "POST", json: { name, isPublished: true, items: [] } }),
    onSuccess: () => {
      toast.success(t("Created the menu “{0}”", [name]))
      setName("")
      queryClient.invalidateQueries({ queryKey: ["menus"] })
    },
  })
  const remove = useMutation({
    mutationFn: (m: Menu) => api(`/api/menus/${m.id}`, { method: "DELETE" }),
    onSuccess: (_, m) => {
      toast.success(t("Deleted the menu “{0}”", [m.name]))
      queryClient.invalidateQueries({ queryKey: ["menus"] })
    },
  })
  return (
    <>
      <PageHeader title="Menu" description={t("Menus in the store footer. System menus cannot be deleted, but their items can be edited.")} />
      <form
        className="mb-4 flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (name.trim()) create.mutate()
        }}
      >
        <Input aria-label={t("New menu name")} placeholder={t("New menu name…")} className="max-w-xs" value={name} onChange={(e) => setName(e.target.value)} />
        <Button type="submit" disabled={!name.trim() || create.isPending}>
          <PlusIcon aria-hidden /> {t("Create menu")}
        </Button>
      </form>
      {query.error ? (
        <ErrorState error={query.error} />
      ) : (
        <DataTable
          caption="Menu"
          rows={query.data}
          isLoading={query.isLoading}
          getRowKey={(m) => m.id}
          rowHref={(m) => `/menus/${m.id}`}
          empty={<EmptyState title={t("No menus yet")} />}
          columns={[
            { key: "name", sortValue: (m) => m.name, header: t("Name"), cell: (m) => <Link className="font-medium hover:underline" to={`/menus/${m.id}`}>{m.name}</Link> },
            { key: "pub", sortValue: (m) => m.isPublished, header: t("Status"), cell: (m) => <FlagDot on={m.isPublished} onLabel={t("Shown")} offLabel={t("Hidden")} /> },
            { key: "sys", sortValue: (m) => m.isSystem, header: t("Type"), cell: (m) => (m.isSystem ? t("System") : t("Custom")) },
            {
              key: "actions",
              header: <span className="sr-only">{t("Actions")}</span>,
              className: "w-24 text-right",
              cell: (m) => (
                <div className="flex justify-end gap-1">
                  <Button variant="ghost" size="icon-sm" aria-label={t("Edit {0}", [m.name])} onClick={() => navigate(`/menus/${m.id}`)}>
                    <PencilIcon />
                  </Button>
                  {m.isSystem ? null : (
                    <ConfirmAction
                      trigger={
                        <Button variant="ghost" size="icon-sm" aria-label={t("Delete {0}", [m.name])} className="text-destructive hover:text-destructive">
                          <Trash2Icon />
                        </Button>
                      }
                      title={t("Delete the menu “{0}”?", [m.name])}
                      description={t("All items in the menu are deleted too.")}
                      confirmLabel={t("Delete")}
                      onConfirm={() => remove.mutateAsync(m)}
                    />
                  )}
                </div>
              ),
            },
          ]}
        />
      )}
    </>
  )
}

export function MenuFormPage() {
  const { id } = useParams()
  const { close } = useRouteDialog()
  const queryClient = useQueryClient()
  const detail = useQuery({ queryKey: ["menus", id], queryFn: () => api<Menu>(`/api/menus/${id}`) })
  const entityTypes = useQuery({ queryKey: ["entity-types-menuable"], queryFn: () => api<{ id: string; name: string }[]>("/api/entity-types/menuable") })
  const [menu, setMenu] = useState<Menu | null>(null)
  const [addType, setAddType] = useState("Category")
  const [picked, setPicked] = useState<number[]>([])
  const [custom, setCustom] = useState({ name: "", link: "" })
  const entities = useQuery({
    queryKey: ["entities", addType],
    queryFn: () => api<Entity[]>(`/api/entities?entityTypeId=${addType}`),
    enabled: addType !== "custom",
  })
  const allEntities = useQuery({ queryKey: ["entities", "all"], queryFn: () => api<Entity[]>("/api/entities") })
  useEffect(() => {
    if (detail.data) setMenu(detail.data)
  }, [detail.data])

  const save = useMutation({
    mutationFn: () => api(`/api/menus/${id}`, { method: "PUT", json: menu }),
    onSuccess: () => {
      toast.success(t("Menu saved"))
      queryClient.invalidateQueries({ queryKey: ["menus"] })
      close()
    },
  })
  const addItems = useMutation({
    mutationFn: (items: Omit<MenuItem, "id">[]) => api<MenuItem[]>(`/api/menus/${id}/add-items`, { method: "POST", json: items }),
    onSuccess: (added) => {
      setMenu((m) => (m ? { ...m, items: [...m.items, ...added.map((a, i) => ({ ...a, parentId: null, displayOrder: m.items.length + i }))] } : m))
      setPicked([])
      setCustom({ name: "", link: "" })
      toast.success(t("Added {0} items", [added.length]))
    },
  })

  if (!menu) return <DialogLoading title={t("Edit menu")} error={detail.error} />

  const updateItem = (itemId: number, patch: Partial<MenuItem>) => setMenu({ ...menu, items: menu.items.map((i) => (i.id === itemId ? { ...i, ...patch } : i)) })
  const roots = menu.items.filter((i) => !i.parentId).sort((a, b) => a.displayOrder - b.displayOrder)
  const childrenOf = (pid: number) => menu.items.filter((i) => i.parentId === pid).sort((a, b) => a.displayOrder - b.displayOrder)
  const entityName = (entityId: number | null) => {
    const e = allEntities.data?.find((x) => x.id === entityId)
    return e ? `${ENTITY_LABEL[e.entityTypeId] ?? e.entityTypeId}: ${e.name} (/${e.slug})` : t("Linked item")
  }

  const row = (item: MenuItem, depth: number) => (
    <li key={item.id} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[minmax(0,1fr)_12rem_6rem_auto]" style={{ marginLeft: depth * 24 }}>
      <div className="grid gap-1">
        {/* Linked items always show the linked category/page name on the storefront, so only custom links are renamable. */}
        <Input
          aria-label={t("Display name")}
          value={item.name}
          readOnly={!!item.entityId}
          title={item.entityId ? t("The name comes from the linked item. Rename it in that category or page.") : undefined}
          className={item.entityId ? "bg-muted/50" : undefined}
          onChange={(e) => updateItem(item.id, { name: e.target.value })}
        />
        {item.entityId ? (
          <span className="text-xs text-muted-foreground">{entityName(item.entityId)}{t(". The name follows this item.")}</span>
        ) : (
          <Input aria-label={t("Slug")} placeholder={t("https://… or /path")} value={item.customLink ?? ""} onChange={(e) => updateItem(item.id, { customLink: e.target.value })} />
        )}
      </div>
      <SelectInput
        className="w-full"
        aria-label={t("Parent item")}
        value={item.parentId}
        onValueChange={(value) => updateItem(item.id, { parentId: value ? Number(value) : null })}
        clearLabel={t("Top level")}
        options={roots.filter((r) => r.id !== item.id).map((r) => ({ value: r.id, label: `${t("Part of:")} ${r.name}` }))}
      />
      <NumberInput aria-label={t("Order")} decimals={0} allowNegative value={item.displayOrder} onValueChange={(v) => updateItem(item.id, { displayOrder: v ?? 0 })} />
      {item.entityId === null && item.id > 0 ? (
        // Custom links are translated per menu item; linked items use their page/category translation.
        <Button type="button" variant="ghost" size="icon-sm" aria-label={t("Translate item {0}", [item.name])} render={<Link to={`/translations/menu-item/${item.id}?back=${encodeURIComponent(`/menus/${id}`)}`} />}>
          <LanguagesIcon />
        </Button>
      ) : null}
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="text-destructive hover:text-destructive"
        aria-label={t("Delete item {0}", [item.name])}
        onClick={() => setMenu({ ...menu, items: menu.items.filter((i) => i.id !== item.id && i.parentId !== item.id) })}
      >
        <Trash2Icon />
      </Button>
    </li>
  )

  return (
    <DialogForm
      title={menu.name}
      description={t("Edit the name, order and parent, then save. New items are added to the menu right away.")}
      onSubmit={(e) => {
        e.preventDefault()
        save.mutate()
      }}
      submitting={save.isPending}
      submitLabel={t("Save menu")}
    >
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="grid min-w-0 content-start gap-6">
          <Section title="Menu">
            <Field label={t("Menu name")} htmlFor="m-name">
              <Input id="m-name" value={menu.name} onChange={(e) => setMenu({ ...menu, name: e.target.value })} />
            </Field>
            <SwitchField id="m-pub" label={t("Visible in the store")} checked={menu.isPublished} onCheckedChange={(v) => setMenu({ ...menu, isPublished: v })} />
          </Section>
          <Section title={t("Items")}>
            {menu.items.length ? (
              <ul className="grid gap-2">{roots.flatMap((r) => [row(r, 0), ...childrenOf(r.id).map((c) => row(c, 1))])}</ul>
            ) : (
              <p className="text-sm text-muted-foreground">{t("The menu has no items yet. Add them in the panel on the right.")}</p>
            )}
          </Section>
        </div>
        <Section title={t("Add item")} className="content-start">
          <Field label={t("Type")} htmlFor="m-type">
            <SelectInput
              id="m-type"
              className="w-full"
              value={addType}
              onValueChange={(value) => {
                setAddType(value)
                setPicked([])
              }}
              options={[...(entityTypes.data ?? []).map((et) => ({ value: et.id, label: ENTITY_LABEL[et.id] ?? et.name })), { value: "custom", label: t("Custom link") }]}
            />
          </Field>
          {addType === "custom" ? (
            <>
              <Field label={t("Display name")} htmlFor="m-cname">
                <Input id="m-cname" value={custom.name} onChange={(e) => setCustom({ ...custom, name: e.target.value })} />
              </Field>
              <Field label={t("Slug")} htmlFor="m-clink">
                <Input id="m-clink" placeholder={t("https://… or /path")} value={custom.link} onChange={(e) => setCustom({ ...custom, link: e.target.value })} />
              </Field>
              <Button
                type="button"
                variant="outline"
                disabled={!custom.name || !custom.link || addItems.isPending}
                onClick={() => addItems.mutate([{ name: custom.name, customLink: custom.link, entityId: null, parentId: null, displayOrder: menu.items.length }])}
              >
                {t("Add to menu")}
              </Button>
            </>
          ) : (
            <>
              <div className="grid max-h-72 gap-1.5 overflow-y-auto rounded-lg border p-3">
                {entities.isLoading ? <p className="text-sm text-muted-foreground">{t("Loading…")}</p> : null}
                {entities.data?.length === 0 ? <p className="text-sm text-muted-foreground">{t("No items.")}</p> : null}
                {entities.data?.map((e) => (
                  <CheckboxField key={e.id} label={e.name} checked={picked.includes(e.id)} onCheckedChange={(v) => setPicked(v ? [...picked, e.id] : picked.filter((x) => x !== e.id))} />
                ))}
              </div>
              <Button
                type="button"
                variant="outline"
                disabled={!picked.length || addItems.isPending}
                onClick={() =>
                  addItems.mutate(
                    picked.map((pid, i) => {
                      const e = entities.data!.find((x) => x.id === pid)!
                      return { name: e.name, entityId: e.id, customLink: null, parentId: null, displayOrder: menu.items.length + i }
                    })
                  )
                }
              >
                {t("Add")}{" "}{picked.length || ""}{" "}{t("selected items")}
              </Button>
            </>
          )}
        </Section>
      </div>
    </DialogForm>
  )
}

/* =====================================================================
 * News
 * ===================================================================== */

type NewsRow = { id: number; name: string; slug: string; isPublished: boolean; createdOn: string }
type NewsForm = {
  id: number
  name: string
  slug: string
  metaTitle: string | null
  metaKeywords: string | null
  metaDescription: string | null
  shortContent: string
  fullContent: string
  isPublished: boolean
  thumbnailImageUrl: string | null
  newsCategoryIds: number[]
}

/** Filters of the news list (server-side, see NewsItemGridFilter). */
const NEWS_FILTERS: FilterDef[] = [
  {
    key: "status",
    field: "Status",
    label: t("Status"),
    type: "multi",
    options: [
      { value: "published", label: t("Published") },
      { value: "draft", label: t("Draft") },
    ],
  },
  {
    key: "category",
    field: "CategoryIds",
    label: t("Content category"),
    type: "multi",
    numeric: true,
    load: async () => (await api<Named[]>("/api/news-categories")).map((c) => ({ value: String(c.id), label: c.name })),
  },
  { key: "created", field: "Created", label: t("Created"), type: "date" },
]

export function NewsListPage() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const page = Number(params.get("page") ?? 1)
  const q = params.get("q") ?? ""
  const filters = useUrlFilters(NEWS_FILTERS)
  const setParam = (key: string, value: string) => {
    const merged = new URLSearchParams(params)
    if (value && !(key === "page" && value === "1")) merged.set(key, value)
    else merged.delete(key)
    if (key !== "page") merged.delete("page")
    setParams(merged)
  }
  const [sort, setSort] = useUrlSort({ predicate: "CreatedOn", reverse: true })
  const pageSize = usePageSize()
  const query = useQuery({
    queryKey: ["news-items", page, pageSize, sort, q, filters.search],
    queryFn: () => fetchGrid<NewsRow>("/api/news-items/grid", { page, pageSize, search: { Name: q || undefined, ...filters.search }, sort }),
    placeholderData: keepPreviousData,
  })
  const remove = useMutation({
    mutationFn: (n: NewsRow) => api(`/api/news-items/${n.id}`, { method: "DELETE" }),
    onSuccess: (_, n) => {
      toast.success(t("Deleted “{0}”", [n.name]))
      queryClient.invalidateQueries({ queryKey: ["news-items"] })
    },
  })
  return (
    <>
      <PageHeader
        title={t("News")}
        description={t("Articles appear in the store's news section.")}
        actions={
          <>
            <Button variant="outline" render={<Link to="/news-categories" />}>
              {t("Content category")}
            </Button>
            <Can permission="news.manage"><Button render={<Link to="/news/new" />}>
              <PlusIcon aria-hidden /> {t("Write article")}
            </Button></Can>
          </>
        }
      />
      <div className="mb-4">
        <FilterBar defs={NEWS_FILTERS} filters={filters}>
          <SearchInput label={t("Search by title")} placeholder={t("Search by title…")} value={q} onChange={(value) => setParam("q", value)} />
        </FilterBar>
      </div>
      {query.error ? (
        <ErrorState error={query.error} />
      ) : (
        <DataTable
          caption={t("News")}
          sort={sort}
          onSortChange={setSort}
          rows={query.data?.items}
          isLoading={query.isLoading}
          getRowKey={(n) => n.id}
          rowHref={(n) => `/news/${n.id}`}
          empty={
            q || Object.keys(filters.values).length ? (
              <EmptyState title={t("No posts match the filters")} />
            ) : (
              <EmptyState title={t("No articles yet")} action={<Can permission="news.manage"><Button render={<Link to="/news/new" />}>{t("Write article")}</Button></Can>} />
            )
          }
          page={page}
          pageCount={query.data?.numberOfPages}
          total={query.data?.totalRecord}
          onPageChange={(next) => setParam("page", String(next))}
          columns={[
            { key: "name", sortKey: "Name", header: t("Title"), cell: (n) => <Link className="font-medium hover:underline" to={`/news/${n.id}`}>{n.name}</Link> },
            { key: "pub", sortKey: "IsPublished", header: t("Status"), cell: (n) => <FlagDot on={n.isPublished} onLabel={t("Published")} offLabel={t("Draft")} /> },
            { key: "created", sortKey: "CreatedOn", header: t("Created"), className: "text-muted-foreground", cell: (n) => formatDateTime(n.createdOn) },
            {
              key: "actions",
              header: <span className="sr-only">{t("Actions")}</span>,
              className: "w-24 text-right",
              cell: (n) => (
                <div className="flex justify-end gap-1">
                  <Button variant="ghost" size="icon-sm" aria-label={t("Edit {0}", [n.name])} onClick={() => navigate(`/news/${n.id}`)}>
                    <PencilIcon />
                  </Button>
                  <ConfirmAction
                    trigger={
                      <Button variant="ghost" size="icon-sm" aria-label={t("Delete {0}", [n.name])} className="text-destructive hover:text-destructive">
                        <Trash2Icon />
                      </Button>
                    }
                    title={t("Delete “{0}”?", [n.name])}
                    description={t("The article will be removed from the store.")}
                    confirmLabel={t("Delete")}
                    onConfirm={() => remove.mutateAsync(n)}
                  />
                </div>
              ),
            },
          ]}
        />
      )}
    </>
  )
}

const EMPTY_NEWS: NewsForm = { id: 0, name: "", slug: "", metaTitle: null, metaKeywords: null, metaDescription: null, shortContent: "", fullContent: "", isPublished: true, thumbnailImageUrl: null, newsCategoryIds: [] }

export function NewsFormPage() {
  const { id } = useParams()
  const isNew = !id || id === "new"
  const { close } = useRouteDialog()
  const queryClient = useQueryClient()
  const detail = useQuery({ queryKey: ["news-items", "detail", id], queryFn: () => api<NewsForm>(`/api/news-items/${id}`), enabled: !isNew })
  const categories = useQuery({ queryKey: ["news-categories"], queryFn: () => api<Named[]>("/api/news-categories") })
  const [form, setForm] = useState<NewsForm>(EMPTY_NEWS)
  const [slugTouched, setSlugTouched] = useState(!isNew)
  const [thumb, setThumb] = useState<File | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  useEffect(() => {
    if (detail.data) setForm({ ...EMPTY_NEWS, ...detail.data, newsCategoryIds: detail.data.newsCategoryIds ?? [] })
  }, [detail.data])
  const set = <K extends keyof NewsForm>(k: K, v: NewsForm[K]) => setForm((f) => ({ ...f, [k]: v }))

  const save = useMutation({
    mutationFn: () => {
      const payload = toFormData({ ...form, thumbnailImage: thumb } as Record<string, unknown>)
      return isNew ? api("/api/news-items", { method: "POST", form: payload }) : api(`/api/news-items/${id}`, { method: "PUT", form: payload })
    },
    onSuccess: () => {
      toast.success(isNew ? t("Published “{0}”", [form.name]) : t("Saved “{0}”", [form.name]))
      queryClient.invalidateQueries({ queryKey: ["news-items"] })
      close()
    },
  })

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const next: Record<string, string> = {}
    if (!form.name.trim()) next.name = t("Enter the title.")
    if (!form.slug.trim()) next.slug = t("Enter the slug.")
    if (!form.shortContent.trim()) next.shortContent = t("Enter the summary.")
    if (!form.fullContent.trim()) next.fullContent = t("Enter the content.")
    setErrors(next)
    if (!Object.keys(next).length) save.mutate()
  }
  if (!isNew && !detail.data) return <DialogLoading title={t("Edit article")} error={detail.error} />
  const thumbUrl = thumb ? URL.createObjectURL(thumb) : form.thumbnailImageUrl

  return (
    <DialogForm
      title={isNew ? t("New article") : form.name}
      onSubmit={submit}
      submitting={save.isPending}
      submitLabel={isNew ? t("Publish article") : t("Save changes")}
      extra={
        isNew ? undefined : (
          <Button variant="outline" render={<Link to={`/translations/news-item/${id}`} />}>
            <LanguagesIcon aria-hidden /> {t("Translations")}
          </Button>
        )
      }
    >
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="grid min-w-0 content-start gap-6">
          <Section title={t("Article")}>
            <Field label={t("Title")} htmlFor="n-name" required error={errors.name}>
              <Input
                id="n-name"
                value={form.name}
                onChange={(e) => {
                  const name = e.target.value
                  setForm((f) => ({ ...f, name, slug: slugTouched ? f.slug : slugify(name) }))
                }}
              />
            </Field>
            <Field label={t("Slug")} htmlFor="n-slug" required error={errors.slug} hint={`/${form.slug || "…"}`}>
              <Input
                id="n-slug"
                value={form.slug}
                onChange={(e) => {
                  setSlugTouched(true)
                  set("slug", e.target.value)
                }}
              />
            </Field>
            <Field label={t("Summary")} htmlFor="n-short" required error={errors.shortContent}>
              <RichTextEditor id="n-short" mediaSource="news" minHeight="6rem" value={form.shortContent} onChange={(v) => set("shortContent", v)} />
            </Field>
            <Field label={t("Content")} htmlFor="n-full" required error={errors.fullContent}>
              <RichTextEditor id="n-full" mediaSource="news" minHeight="20rem" value={form.fullContent} onChange={(v) => set("fullContent", v)} />
            </Field>
          </Section>
        </div>
        <div className="grid content-start gap-6">
          <Section title={t("Publish")}>
            <SwitchField id="n-pub" label={t("Published in the store")} checked={form.isPublished} onCheckedChange={(v) => set("isPublished", v)} />
            <Field label={t("Thumbnail")}>
              <label htmlFor="n-thumb" className="grid aspect-video cursor-pointer place-items-center overflow-hidden rounded-lg border border-dashed bg-muted/40 hover:border-primary">
                {thumbUrl ? <img src={thumbUrl} alt="" className="size-full object-cover" /> : <span className="flex flex-col items-center gap-1 text-xs text-muted-foreground"><ImagePlusIcon className="size-5" aria-hidden /> {t("Choose image")}</span>}
              </label>
              <input id="n-thumb" type="file" accept="image/png,image/jpeg,image/gif,image/webp" className="sr-only" onChange={(e) => setThumb(e.target.files?.[0] ?? null)} />
            </Field>
          </Section>
          <Section title={t("Content category")}>
            {categories.data?.length ? (
              <div className="grid gap-1.5">
                {categories.data.map((c) => (
                  <CheckboxField key={c.id} label={c.name} checked={form.newsCategoryIds.includes(c.id)}
                      onCheckedChange={(v) => set("newsCategoryIds", v ? [...form.newsCategoryIds, c.id] : form.newsCategoryIds.filter((x) => x !== c.id))} />
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                {t("No content categories yet.")}{" "}<Link className="text-primary hover:underline" to="/news-categories">{t("Create category")}</Link>
              </p>
            )}
          </Section>
          <Section title="SEO">
            <Field label={t("SEO title")} htmlFor="n-mt">
              <Input id="n-mt" value={form.metaTitle ?? ""} onChange={(e) => set("metaTitle", e.target.value || null)} />
            </Field>
            <Field label={t("Keyword")} htmlFor="n-mk">
              <Input id="n-mk" value={form.metaKeywords ?? ""} onChange={(e) => set("metaKeywords", e.target.value || null)} />
            </Field>
            <Field label={t("Description")} htmlFor="n-md">
              <Textarea id="n-md" rows={2} value={form.metaDescription ?? ""} onChange={(e) => set("metaDescription", e.target.value || null)} />
            </Field>
          </Section>
        </div>
      </div>
    </DialogForm>
  )
}

/* =====================================================================
 * Localization (UI string translations)
 * ===================================================================== */

type Resource = { key: string; value: string; cultureId: string; isTranslated: boolean }

export function LocalizationPage() {
  const queryClient = useQueryClient()
  // Every language, the default one included (UI strings are keyed in English and translated for each language).
  const cultures = useQuery({ queryKey: ["languages"], queryFn: () => api<{ id: string; name: string; isDefault: boolean }[]>("/api/languages") })
  const [params, setParams] = useSearchParams()
  const culture = params.get("culture") ?? cultures.data?.find((c) => c.isDefault)?.id ?? cultures.data?.[0]?.id ?? ""
  const setCulture = (next: string) => setParams((current) => {
    const merged = new URLSearchParams(current)
    merged.set("culture", next)
    return merged
  }, { replace: true })
  const [filter, setFilter] = useState("")
  const [onlyMissing, setOnlyMissing] = useState(false)
  const [edits, setEdits] = useState<Record<string, string>>({})
  // Paged on the server: typing waits 300 ms before it filters; edits survive paging until "Save".
  const [search, setSearch] = useState("")
  useEffect(() => {
    const timer = setTimeout(() => setSearch(filter.trim()), 300)
    return () => clearTimeout(timer)
  }, [filter])
  const [page, setPage] = useState(1)
  const [sort, setSort] = useState<SortValue | undefined>({ predicate: "Key", reverse: false })
  const pageSize = usePageSize()
  useEffect(() => setPage(1), [culture, search, onlyMissing])
  const resources = useQuery({
    queryKey: ["resources", culture, page, pageSize, sort, search, onlyMissing],
    queryFn: () =>
      fetchGrid<Resource>(`/api/localization/resources/grid?cultureId=${encodeURIComponent(culture)}`, {
        page,
        pageSize,
        sort,
        search: { Text: search || undefined, OnlyMissing: onlyMissing || undefined },
      }),
    enabled: !!culture,
    placeholderData: keepPreviousData,
  })
  useEffect(() => setEdits({}), [culture])
  const changed = Object.keys(edits)

  const save = useMutation({
    mutationFn: () => api(`/api/localization/update-resources?cultureId=${encodeURIComponent(culture)}`, { method: "POST", json: changed.map((key) => ({ key, value: edits[key], cultureId: culture })) }),
    onSuccess: () => {
      toast.success(t("Saved {0} translations", [changed.length]))
      setEdits({})
      queryClient.invalidateQueries({ queryKey: ["resources", culture] })
    },
  })

  return (
    <>
      <PageHeader
        title={t("Translate UI")}
        description={t("Translate the fixed text of the store (buttons, labels, messages) into other languages.")}
        actions={
          <Button disabled={!changed.length || save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? t("Saving…") : changed.length ? t("Save {0} changes", [changed.length]) : t("Save")}
          </Button>
        }
      />
      {cultures.isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : !cultures.data?.length ? (
        <EmptyState
          className="border border-dashed"
            title={t("No languages to translate into")}
          description={t("The store only has its default language. Add a language on the Languages page (for example English), then come back here to translate.")}
          action={<Button variant="outline" render={<Link to="/languages" />}>{t("Open the Languages page")}</Button>}
        />
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <SelectInput aria-label={t("Language")} className="w-56" value={culture} onValueChange={setCulture} options={cultures.data.map((c) => ({ value: c.id, label: `${c.name} (${c.id})` }))} />
            <Input aria-label={t("Filter strings")} placeholder={t("Filter by text…")} className="max-w-xs" value={filter} onChange={(e) => setFilter(e.target.value)} />
            <CheckboxField className="w-auto" label={t("Untranslated strings only")} checked={onlyMissing} onCheckedChange={(v) => setOnlyMissing(Boolean(v))} />
          </div>
          {resources.error ? (
            <ErrorState error={resources.error} />
          ) : (
            <DataTable
              caption={t("UI strings")}
              rows={resources.data?.items}
              isLoading={resources.isLoading}
              page={page}
              pageCount={resources.data?.numberOfPages}
              total={resources.data?.totalRecord}
              onPageChange={setPage}
              sort={sort}
              onSortChange={(next) => {
                setSort(next)
                setPage(1)
              }}
              getRowKey={(r) => r.key}
              empty={search || onlyMissing ? <EmptyState title={t("No matching strings")} /> : <EmptyState title={t("No strings")} description={t("Strings are created the first time the storefront uses them.")} />}
              columns={[
                { key: "key", sortKey: "Key", header: t("Source string"), className: "max-w-sm whitespace-normal text-sm", cell: (r) => r.key },
                {
                  key: "value",
                  // Sorting this column puts the untranslated strings first.
                  sortKey: "IsTranslated",
                  header: t("Translation ({0})", [culture]),
                  cell: (r) => (
                    <Input
                      aria-label={t("Translation of {0}", [r.key])}
                      value={edits[r.key] ?? (r.isTranslated ? r.value : "")}
                      placeholder={r.isTranslated ? "" : t("Not translated")}
                      onChange={(e) => setEdits({ ...edits, [r.key]: e.target.value })}
                    />
                  ),
                },
              ]}
            />
          )}
        </>
      )}
    </>
  )
}
