import { MapPinnedIcon, PackagePlusIcon } from "lucide-react"
import { lazy, Suspense } from "react"
import { Link } from "react-router"
import { api } from "@/lib/api"
import { formatDateTime, useMoney } from "@/lib/format"
import { loaders, type FormState, type Option, type ResourceConfig } from "@/components/resource"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { FlagDot } from "@/components/status"
import { locale, t } from "@/lib/i18n"

/* Config for the simple admin entities rendered by ResourceListPage / ResourceFormPage. */

type Row = Record<string, unknown>
const text = (key: string) => (row: Row) => (row[key] === null || row[key] === undefined || row[key] === "" ? <span className="text-muted-foreground">—</span> : String(row[key]))
const name = (row: Row) => String(row.name ?? "")
/** Client-side sort value for plain (non-grid) lists. */
const field = (key: string) => (row: Row) => row[key] as string | number | boolean | null | undefined
const activeBadge = (key: string, on = t("In use"), offLabel = t("Off")) => (row: Row) => (row[key] ? <Badge>{on}</Badge> : <Badge variant="outline">{offLabel}</Badge>)

/** Money of a grid row (null = hidden without the inventory.cost permission). */
function MoneyCell({ value }: { value: number | null | undefined }) {
  const money = useMoney()
  return <>{money(value)}</>
}

// The map (Leaflet) loads only when a form shows it.
const PointPicker = lazy(() => import("@/components/map-view").then((m) => ({ default: m.PointPicker })))

const countryOptions = async (): Promise<Option[]> => (await api<Row[]>("/api/countries")).map((c) => ({ value: String(c.id), label: String(c.name) }))
const stateOptions = async (form: FormState): Promise<Option[]> =>
  form.countryId ? (await api<Row[]>(`/api/countries/${form.countryId}/states-provinces`)).map((s) => ({ value: String(s.id), label: String(s.name) })) : []
const districtOptions = async (form: FormState): Promise<Option[]> =>
  form.stateOrProvinceId ? (await api<Row[]>(`/api/states-provinces/${form.stateOrProvinceId}/districts`)).map((d) => ({ value: String(d.id), label: String(d.name) })) : []

const seoFields = [
  { name: "metaTitle", label: t("SEO title"), type: "text" as const },
  { name: "metaKeywords", label: t("SEO keywords"), type: "text" as const },
  { name: "metaDescription", label: t("SEO description"), type: "textarea" as const },
]

export const productAttributeGroups: ResourceConfig = {
  path: "product-attribute-groups",
  permission: "catalog.attributes.manage",
  title: t("Attribute groups"),
  description: t("Groups product attributes in the specification table."),
  singular: t("attribute group"),
  list: () => "/api/product-attribute-groups",
  columns: [{ key: "name", sortValue: name, header: t("Group name"), cell: (r) => <span className="font-medium">{name(r)}</span> }],
  rowLabel: name,
  api: {
    get: (id) => `/api/product-attribute-groups/${id}`,
    create: () => "/api/product-attribute-groups",
    update: (id) => `/api/product-attribute-groups/${id}`,
    remove: (id) => `/api/product-attribute-groups/${id}`,
  },
  groups: [{ title: t("Information"), fields: [{ name: "name", label: t("Group name"), type: "text", required: true }] }],
  defaults: () => ({ name: "" }),
}

export const productAttributes: ResourceConfig = {
  path: "product-attributes",
  permission: "catalog.attributes.manage",
  title: t("Product attributes"),
  description: t("Specifications that can be assigned to products, e.g. Origin, Material."),
  singular: t("attribute"),
  list: () => "/api/product-attributes",
  columns: [
    { key: "name", sortValue: name, header: t("Name"), cell: (r) => <span className="font-medium">{name(r)}</span> },
    { key: "group", sortValue: field("groupName"), header: t("Group"), cell: text("groupName") },
  ],
  rowLabel: name,
  api: {
    get: (id) => `/api/product-attributes/${id}`,
    create: () => "/api/product-attributes",
    update: (id) => `/api/product-attributes/${id}`,
    remove: (id) => `/api/product-attributes/${id}`,
  },
  groups: [
    {
      title: t("Information"),
      fields: [
        { name: "name", label: t("Attribute name"), type: "text", required: true },
        { name: "groupId", label: t("Group"), type: "select", numeric: true, required: true, load: loaders.list("/api/product-attribute-groups") },
      ],
    },
  ],
  defaults: () => ({ name: "", groupId: null }),
  rowActions: (r) => (
    <Button variant="ghost" size="sm" render={<Link to={`/translations/product-attribute/${r.id}`} />}>
      {t("Translations")}
    </Button>
  ),
}

export const productOptions: ResourceConfig = {
  path: "product-options",
  permission: "catalog.attributes.manage",
  title: t("Product options"),
  description: t("Variation types such as Size or Color. The values are entered in each product."),
  singular: t("option"),
  list: () => "/api/product-options",
  columns: [{ key: "name", sortValue: name, header: t("Name"), cell: (r) => <span className="font-medium">{name(r)}</span> }],
  rowLabel: name,
  api: {
    get: (id) => `/api/product-options/${id}`,
    create: () => "/api/product-options",
    update: (id) => `/api/product-options/${id}`,
    remove: (id) => `/api/product-options/${id}`,
  },
  groups: [{ title: t("Information"), fields: [{ name: "name", label: t("Option name"), type: "text", required: true }] }],
  defaults: () => ({ name: "" }),
  deleteDescription: t("Only possible while no product uses this option."),
  rowActions: (r) => (
    <Button variant="ghost" size="sm" render={<Link to={`/translations/product-option/${r.id}`} />}>
      {t("Translations")}
    </Button>
  ),
}

export const taxClasses: ResourceConfig = {
  path: "tax-classes",
  permission: "settings.store.manage",
  title: t("Tax class"),
  description: t("Each product belongs to a tax class; rates are set per area under Tax rates."),
  singular: t("tax class"),
  list: () => "/api/tax-classes",
  columns: [{ key: "name", sortValue: name, header: t("Name"), cell: (r) => <span className="font-medium">{name(r)}</span> }],
  rowLabel: name,
  api: { get: (id) => `/api/tax-classes/${id}`, create: () => "/api/tax-classes", update: (id) => `/api/tax-classes/${id}`, remove: (id) => `/api/tax-classes/${id}` },
  groups: [{ title: t("Information"), fields: [{ name: "name", label: t("Tax class name"), type: "text", required: true }] }],
  defaults: () => ({ name: "" }),
}

export const taxRates: ResourceConfig = {
  path: "tax-rates",
  permission: "settings.store.manage",
  title: t("Tax rates"),
  description: t("Tax rates by tax class and shipping area."),
  singular: t("tax rate"),
  list: () => "/api/tax-rates",
  columns: [
    { key: "class", sortValue: field("tagClassName"), header: t("Tax class"), cell: (r) => <span className="font-medium">{String(r.tagClassName ?? "")}</span> },
    { key: "country", sortValue: field("countryName"), header: t("Country"), cell: text("countryName") },
    { key: "state", sortValue: field("stateOrProvinceName"), header: t("State / province"), cell: text("stateOrProvinceName") },
    { key: "zip", sortValue: field("zipCode"), header: t("Postal code"), cell: text("zipCode") },
    { key: "rate", sortValue: (r) => Number(r.rate), header: t("Tax rates"), className: "text-right", cell: (r) => `${Number(r.rate)}%` },
  ],
  rowLabel: (r) => `${r.tagClassName} ${r.countryName}`,
  api: { get: (id) => `/api/tax-rates/${id}`, create: () => "/api/tax-rates", update: (id) => `/api/tax-rates/${id}`, remove: (id) => `/api/tax-rates/${id}` },
  groups: [
    {
      title: t("Information"),
      fields: [
        { name: "taxClassId", label: t("Tax class"), type: "select", numeric: true, required: true, load: loaders.list("/api/tax-classes") },
        { name: "rate", label: t("Tax rate (%)"), type: "number", required: true, decimals: 2 },
        { name: "countryId", label: t("Country"), type: "select", required: true, load: countryOptions },
        { name: "stateOrProvinceId", label: t("State / province"), type: "select", numeric: true, deps: ["countryId"], load: stateOptions, emptyLabel: t("All") },
        { name: "zipCode", label: t("Postal code"), type: "text", hint: t("Leave empty to apply to every code.") },
      ],
    },
  ],
  defaults: () => ({ taxClassId: null, countryId: "VN", stateOrProvinceId: null, rate: 0, zipCode: "" }),
  headerExtra: () => (
    <Button variant="outline" render={<Link to="/tax-rates/import" />}>
      {t("Import from CSV")}
    </Button>
  ),
}

export const newsCategories: ResourceConfig = {
  path: "news-categories",
  permission: "news.manage",
  title: t("News categories"),
  singular: t("category"),
  list: () => "/api/news-categories",
  columns: [
    { key: "name", sortValue: name, header: t("Name"), cell: (r) => <span className="font-medium">{name(r)}</span> },
    { key: "slug", sortValue: field("slug"), header: t("Slug"), className: "text-muted-foreground", cell: (r) => `/${r.slug}` },
    { key: "pub", sortValue: field("isPublished"), header: t("Status"), cell: activeBadge("isPublished", t("Visible"), t("Hidden")) },
  ],
  rowLabel: name,
  api: { get: (id) => `/api/news-categories/${id}`, create: () => "/api/news-categories", update: (id) => `/api/news-categories/${id}`, remove: (id) => `/api/news-categories/${id}` },
  groups: [
    {
      title: t("Information"),
      fields: [
        { name: "name", label: t("Content category name"), type: "text", required: true },
        { name: "slug", label: t("Slug"), type: "slug", from: "name", required: true },
        { name: "isPublished", label: t("Visible in the store"), type: "switch" },
      ],
    },
    { title: "SEO", fields: seoFields },
  ],
  defaults: () => ({ name: "", slug: "", isPublished: true, metaTitle: "", metaKeywords: "", metaDescription: "" }),
  rowActions: (r) => (
    <Button variant="ghost" size="sm" render={<Link to={`/translations/news-category/${r.id}`} />}>
      {t("Translations")}
    </Button>
  ),
}

export const contactAreas: ResourceConfig = {
  path: "contact-areas",
  permission: "contacts.manage",
  title: t("Contact topics"),
  description: t("Customers choose a topic when they send the store's contact form."),
  singular: t("topic"),
  list: () => "/api/contact-area",
  columns: [{ key: "name", sortValue: name, header: t("Name"), cell: (r) => <span className="font-medium">{name(r)}</span> }],
  rowLabel: name,
  api: { get: (id) => `/api/contact-area/${id}`, create: () => "/api/contact-area", update: (id) => `/api/contact-area/${id}`, remove: (id) => `/api/contact-area/${id}` },
  groups: [{ title: t("Information"), fields: [{ name: "name", label: t("Topic name"), type: "text", required: true }] }],
  defaults: () => ({ name: "" }),
  rowActions: (r) => (
    <Button variant="ghost" size="sm" render={<Link to={`/translations/contact-area/${r.id}`} />}>
      {t("Translations")}
    </Button>
  ),
}

export const customerGroups: ResourceConfig = {
  path: "customer-groups",
  permission: "customers.manage",
  title: t("Customer groups"),
  description: t("Used to give a discount code to a specific group of customers."),
  singular: t("customer group"),
  list: () => "/api/customergroups/grid",
  grid: true,
  search: "Name",
  columns: [
    { key: "name", sortKey: "Name", header: t("Name"), cell: (r) => <span className="font-medium">{name(r)}</span> },
    { key: "desc", header: t("Description"), className: "max-w-md truncate", cell: text("description") },
    { key: "active", sortKey: "IsActive", header: t("Status"), cell: activeBadge("isActive") },
    { key: "created", sortKey: "CreatedOn", header: t("Created"), className: "text-muted-foreground", cell: (r) => formatDateTime(String(r.createdOn)) },
  ],
  rowLabel: name,
  api: { get: (id) => `/api/customergroups/${id}`, create: () => "/api/customergroups", update: (id) => `/api/customergroups/${id}`, remove: (id) => `/api/customergroups/${id}` },
  groups: [
    {
      title: t("Information"),
      fields: [
        { name: "name", label: t("Group name"), type: "text", required: true },
        { name: "description", label: t("Description"), type: "textarea" },
        { name: "isActive", label: t("In use"), type: "switch" },
      ],
    },
  ],
  defaults: () => ({ name: "", description: "", isActive: true }),
}

export const countries: ResourceConfig = {
  path: "countries",
  permission: "settings.store.manage",
  title: t("Country"),
  description: t("Countries for shipping / billing and the address fields to fill in."),
  singular: t("country"),
  list: () => "/api/countries/grid",
  grid: true,
  search: "Name",
  columns: [
    { key: "id", sortKey: "Id", header: t("Code"), className: "font-mono text-xs", cell: (r) => String(r.id) },
    { key: "name", sortKey: "Name", header: t("Name"), cell: (r) => <span className="font-medium">{name(r)}</span> },
    { key: "ship", sortKey: "IsShippingEnabled", header: t("Fulfillment"), cell: activeBadge("isShippingEnabled", t("Yes"), t("No")) },
    { key: "bill", sortKey: "IsBillingEnabled", header: t("Payment"), cell: activeBadge("isBillingEnabled", t("Yes"), t("No")) },
  ],
  rowLabel: name,
  api: { get: (id) => `/api/countries/${id}`, create: () => "/api/countries", update: (id) => `/api/countries/${id}`, remove: (id) => `/api/countries/${id}` },
  groups: [
    {
      title: t("Information"),
      fields: [
        { name: "id", label: t("2-letter code (ISO)"), type: "text", required: true, hint: t("For example VN, US. Cannot be changed after creation.") },
        { name: "code3", label: t("3-letter code"), type: "text" },
        { name: "name", label: t("Country name"), type: "text", required: true },
        { name: "isShippingEnabled", label: t("Accepts shipping"), type: "switch" },
        { name: "isBillingEnabled", label: t("Accepts billing addresses"), type: "switch" },
      ],
    },
    {
      title: t("Address fields"),
      description: t("Turn on the fields customers fill in when they choose this country."),
      fields: [
        { name: "isDistrictEnabled", label: t("Ward / commune"), type: "switch" },
        { name: "isCityEnabled", label: t("City"), type: "switch" },
        { name: "isZipCodeEnabled", label: t("Postal code"), type: "switch" },
      ],
    },
  ],
  defaults: () => ({ id: "", code3: "", name: "", isShippingEnabled: true, isBillingEnabled: true, isDistrictEnabled: false, isCityEnabled: true, isZipCodeEnabled: true }),
  rowActions: (r) => (
    <Button variant="ghost" size="sm" render={<Link to={`/countries/${r.id}/states`} />}>
      <MapPinnedIcon aria-hidden /> {t("State / province")}
    </Button>
  ),
  deleteDescription: t("Only possible while the country has no states/provinces or addresses."),
}

export const states: ResourceConfig = {
  path: "states",
  permission: "settings.store.manage",
  title: t("State / province"),
  singular: t("state / province"),
  list: (p) => `/api/states-provinces/grid?countryId=${p.countryId}`,
  grid: true,
  search: "Name",
  columns: [
    { key: "name", sortKey: "Name", header: t("Name"), cell: (r) => <span className="font-medium">{name(r)}</span> },
    { key: "code", sortKey: "Code", header: t("Code"), cell: text("code") },
  ],
  rowLabel: name,
  api: { get: (id) => `/api/states-provinces/${id}`, create: () => "/api/states-provinces", update: (id) => `/api/states-provinces/${id}`, remove: (id) => `/api/states-provinces/${id}` },
  groups: [
    {
      title: t("Information"),
      fields: [
        { name: "name", label: t("Name"), type: "text", required: true },
        { name: "code", label: t("Code"), type: "text" },
        { name: "type", label: t("Type"), type: "text", placeholder: t("Province, City…") },
      ],
    },
  ],
  defaults: (p) => ({ name: "", code: "", type: "", countryId: p.countryId }),
  toPayload: (f, p) => ({ ...f, countryId: p.countryId }),
  headerExtra: () => (
    <Button variant="outline" render={<Link to="/countries" />}>
      {t("All countries")}
    </Button>
  ),
}

export const warehouses: ResourceConfig = {
  path: "warehouses",
  permission: "inventory.manage",
  title: t("Warehouses"),
  description: t("Where stock is kept. Stock and shipments are tracked per warehouse."),
  singular: "kho",
  list: () => "/api/warehouses/grid",
  grid: true,
  search: "Name",
  columns: [
    {
      key: "name",
      sortKey: "Name",
      header: t("Warehouse name"),
      cell: (r) => (
        <span className="grid">
          <span className="font-medium">{name(r)}</span>
          {r.code ? <span className="text-xs text-muted-foreground">{String(r.code)}</span> : null}
        </span>
      ),
    },
    { key: "priority", sortKey: "Priority", header: t("Priority"), className: "text-right tabular-nums", cell: (r) => String(r.priority ?? 0) },
    { key: "active", sortKey: "IsActive", header: t("Status"), cell: (r) => <FlagDot on={Boolean(r.isActive)} onLabel={t("In use")} offLabel={t("Inactive")} /> },
    { key: "products", header: t("Products"), className: "text-right tabular-nums", cell: (r) => Number(r.productCount ?? 0).toLocaleString(locale) },
    {
      key: "qty",
      header: t("On hand / held"),
      className: "text-right tabular-nums",
      cell: (r) => `${Number(r.quantity ?? 0).toLocaleString(locale)} / ${Number(r.reservedQuantity ?? 0).toLocaleString(locale)}`,
    },
    { key: "value", header: t("Stock value"), className: "text-right tabular-nums", cell: (r) => <MoneyCell value={r.stockValue as number | null} /> },
  ],
  rowLabel: name,
  api: { get: (id) => `/api/warehouses/${id}`, create: () => "/api/warehouses", update: (id) => `/api/warehouses/${id}`, remove: (id) => `/api/warehouses/${id}` },
  groups: [
    {
      title: t("Inventory"),
      fields: [
        { name: "name", label: t("Warehouse name"), type: "text", required: true },
        { name: "code", label: t("Warehouse code"), type: "text", hint: t("Short code printed on stock documents, e.g. HCM1.") },
        { name: "priority", label: t("Priority"), type: "number", hint: t("When an order is placed, stock is held in the lowest-numbered warehouse that has everything; if none has, warehouses are used in this order.") },
        {
          name: "isActive",
          label: t("In use"),
          type: "switch",
          description: t("An inactive warehouse does not count towards available stock and takes no new documents. It cannot be turned off while it holds stock for orders."),
        },
        {
          name: "vendorId",
          label: t("Sellers"),
          type: "select",
          numeric: true,
          emptyLabel: t("The store (no seller)"),
          hint: t("A seller's warehouse holds only their products and shows in the seller portal. It cannot change once the warehouse holds stock."),
          load: loaders.list("/api/vendors"),
        },
      ],
    },
    {
      title: t("Address"),
      fields: [
        { name: "contactName", label: t("Contact person"), type: "text", required: true },
        { name: "phone", label: t("Phone"), type: "text" },
        { name: "addressLine1", label: t("Address"), type: "text", required: true },
        { name: "addressLine2", label: t("Address (line 2)"), type: "text" },
        { name: "countryId", label: t("Country"), type: "select", required: true, load: countryOptions },
        { name: "stateOrProvinceId", label: t("State / province"), type: "select", numeric: true, required: true, deps: ["countryId"], load: stateOptions },
        { name: "districtId", label: t("Ward / commune"), type: "select", numeric: true, deps: ["stateOrProvinceId"], load: districtOptions },
        { name: "city", label: t("City"), type: "text" },
        { name: "zipCode", label: t("Postal code"), type: "text" },
      ],
    },
    {
      title: t("Location on the map"),
      description: t("Pin the warehouse gate: Grab drivers come to these coordinates to pick up."),
      fields: [
        {
          name: "latitude",
          label: t("Warehouse location"),
          type: "custom",
          render: ({ form, setForm }) => (
            <Suspense fallback={<div className="h-64 rounded-lg border" />}>
              <PointPicker
                value={typeof form.latitude === "number" && typeof form.longitude === "number" ? { latitude: form.latitude, longitude: form.longitude } : null}
                onChange={(p) => setForm({ latitude: p?.latitude ?? null, longitude: p?.longitude ?? null })}
                query={[form.addressLine1, form.city].filter(Boolean).join(", ")}
              />
            </Suspense>
          ),
        },
      ],
    },
  ],
  defaults: () => ({ name: "", code: "", priority: 0, isActive: true, contactName: "", phone: "", addressLine1: "", addressLine2: "", countryId: "VN", stateOrProvinceId: null, districtId: null, city: "", zipCode: "", latitude: null, longitude: null, vendorId: null }),
  toPayload: (f) => ({ ...f, priority: Number(f.priority ?? 0) }),
  rowActions: (r) => (
    <Button variant="ghost" size="sm" render={<Link to={`/warehouses/${r.id}/products`} />}>
      <PackagePlusIcon aria-hidden /> {t("Products")}
    </Button>
  ),
}

export const suppliers: ResourceConfig = {
  path: "suppliers",
  permission: "inventory.manage",
  title: t("Suppliers"),
  description: t("Where the store buys goods. Purchase receipts and returns to supplier pick from this list."),
  singular: t("supplier"),
  list: () => "/api/suppliers/grid",
  grid: true,
  search: "Search",
  columns: [
    {
      key: "name",
      sortKey: "Name",
      header: t("Suppliers"),
      cell: (r) => (
        <span className="grid">
          <span className="font-medium">{name(r)}</span>
          {r.code ? <span className="text-xs text-muted-foreground">{String(r.code)}</span> : null}
        </span>
      ),
    },
    { key: "tax", sortKey: "TaxCode", header: t("Tax ID"), cell: text("taxCode") },
    {
      key: "contact",
      sortKey: "ContactName",
      header: t("Contacts"),
      cell: (r) => (
        <span className="grid">
          <span>{String(r.contactName ?? "") || "—"}</span>
          <span className="text-xs text-muted-foreground">{[r.phone, r.email].filter(Boolean).join(" · ")}</span>
        </span>
      ),
    },
    { key: "receipts", header: t("Stock receipt"), className: "text-right tabular-nums", cell: (r) => String(r.receiptCount ?? 0) },
    { key: "active", sortKey: "IsActive", header: t("Status"), cell: (r) => <FlagDot on={Boolean(r.isActive)} onLabel={t("Trading")} offLabel={t("Not trading")} /> },
  ],
  rowLabel: name,
  api: { get: (id) => `/api/suppliers/${id}`, create: () => "/api/suppliers", update: (id) => `/api/suppliers/${id}`, remove: (id) => `/api/suppliers/${id}` },
  groups: [
    {
      title: t("Suppliers"),
      fields: [
        { name: "name", label: t("Name"), type: "text", required: true },
        { name: "code", label: t("Code"), type: "text" },
        { name: "taxCode", label: t("Tax ID"), type: "text" },
        { name: "isActive", label: t("Trading"), type: "switch", description: t("Inactive suppliers are not offered on new documents.") },
      ],
    },
    {
      title: t("Contacts"),
      fields: [
        { name: "contactName", label: t("Contact person"), type: "text" },
        { name: "phone", label: t("Phone"), type: "text" },
        { name: "email", label: "Email", type: "email" },
        { name: "address", label: t("Address"), type: "textarea" },
        { name: "note", label: t("Note"), type: "textarea" },
      ],
    },
  ],
  defaults: () => ({ name: "", code: "", taxCode: "", contactName: "", phone: "", email: "", address: "", note: "", isActive: true }),
  deleteDescription: t("A supplier with receipts cannot be deleted: mark it inactive instead."),
}

export const widgetCategories: ResourceConfig = {
  path: "widget-categories",
  permission: "cms.widgets.manage",
  title: t("Widget groups"),
  description: t("Group widgets (e.g. Sales, Products, Hero) to find and filter them easily in the widget list. Groups are only used in the admin."),
  singular: t("widget group"),
  list: () => "/api/widget-categories",
  columns: [
    { key: "name", sortValue: name, header: t("Group name"), cell: (r) => <span className="font-medium">{name(r)}</span> },
    { key: "description", sortValue: field("description"), header: t("Description"), className: "text-muted-foreground", cell: text("description") },
    {
      key: "widgets",
      sortValue: field("widgetCount"),
      header: t("Widgets"),
      className: "text-right",
      cell: (r) => (
        <Link className="hover:underline" to={`/widgets?group=${r.id}`}>
          {String(r.widgetCount)}
        </Link>
      ),
    },
    { key: "order", sortValue: field("displayOrder"), header: t("Order"), className: "text-right", cell: text("displayOrder") },
  ],
  rowLabel: name,
  api: { get: (id) => `/api/widget-categories/${id}`, create: () => "/api/widget-categories", update: (id) => `/api/widget-categories/${id}`, remove: (id) => `/api/widget-categories/${id}` },
  groups: [
    {
      title: t("Information"),
      fields: [
        { name: "name", label: t("Group name"), type: "text", required: true },
        { name: "description", label: t("Description"), type: "textarea" },
        { name: "displayOrder", label: t("Order"), type: "number", hint: t("Lower numbers come first in the group list.") },
      ],
    },
  ],
  defaults: () => ({ name: "", description: "", displayOrder: 0 }),
  deleteDescription: t("The group's widgets are kept; they just no longer belong to a group."),
}

export const pageCategories: ResourceConfig = {
  path: "page-categories",
  permission: "cms.pages.manage",
  title: t("Page categories"),
  description: t("Category tree for content pages (e.g. Policies > Returns, Guides > Shopping). Each category has its own storefront URL listing its subcategories and published pages; pages in a category get a breadcrumb and a list of the pages in the same section."),
  singular: t("page category"),
  list: () => "/api/page-categories",
  columns: [
    {
      key: "name",
      sortValue: field("path"),
      header: t("Content category name"),
      cell: (r) => (
        <span className="font-medium" style={{ paddingLeft: `${Number(r.depth ?? 0) * 1.25}rem` }}>
          {Number(r.depth) > 0 ? <span className="mr-1.5 text-muted-foreground">└</span> : null}
          {name(r)}
        </span>
      ),
    },
    { key: "slug", sortValue: field("slug"), header: t("Slug"), className: "text-muted-foreground", cell: (r) => `/${r.slug}` },
    {
      key: "pages",
      sortValue: field("pageCount"),
      header: t("Pages"),
      className: "text-right",
      cell: (r) => (
        <Link className="hover:underline" to={`/pages?category=${r.id}`}>
          {String(r.pageCount)}
        </Link>
      ),
    },
    { key: "order", sortValue: field("displayOrder"), header: t("Order"), className: "text-right", cell: text("displayOrder") },
    { key: "pub", sortValue: field("isPublished"), header: t("Status"), cell: activeBadge("isPublished", t("Visible"), t("Hidden")) },
  ],
  rowLabel: name,
  api: { get: (id) => `/api/page-categories/${id}`, create: () => "/api/page-categories", update: (id) => `/api/page-categories/${id}`, remove: (id) => `/api/page-categories/${id}` },
  groups: [
    {
      title: t("Information"),
      fields: [
        { name: "name", label: t("Content category name"), type: "text", required: true },
        { name: "slug", label: t("Slug"), type: "slug", from: "name", required: true },
        { name: "parentId", label: t("Parent content category"), type: "select", numeric: true, load: loaders.list("/api/page-categories", "path"), emptyLabel: t("None (top level)") },
        { name: "description", label: t("Description"), type: "textarea", hint: t("Shown under the category page title.") },
        { name: "displayOrder", label: t("Order"), type: "number", hint: t("Smaller numbers come first.") },
        { name: "isPublished", label: t("Visible in the store"), type: "switch" },
      ],
    },
    {
      title: "SEO",
      fields: [
        { name: "metaTitle", label: t("SEO title"), type: "text" },
        { name: "metaDescription", label: t("SEO description"), type: "textarea" },
      ],
    },
  ],
  defaults: () => ({ name: "", slug: "", parentId: "", description: "", displayOrder: 0, isPublished: true, metaTitle: "", metaDescription: "" }),
  rowActions: (r) => (
    <Button variant="ghost" size="sm" render={<Link to={`/translations/page-category/${r.id}`} />}>
      {t("Translations")}
    </Button>
  ),
  deleteDescription: t("Its pages are kept, just without a category. A category with subcategories cannot be deleted."),
}

export const pageGroups: ResourceConfig = {
  path: "page-groups",
  permission: "cms.pages.manage",
  title: t("Page groups"),
  description: t("Group content pages (e.g. Legal, Landing pages, Support) to find and filter them easily. Groups are only used in the admin; the store does not show them."),
  singular: t("page group"),
  list: () => "/api/page-groups",
  columns: [
    { key: "name", sortValue: name, header: t("Group name"), cell: (r) => <span className="font-medium">{name(r)}</span> },
    { key: "description", sortValue: field("description"), header: t("Description"), className: "text-muted-foreground", cell: text("description") },
    {
      key: "pages",
      sortValue: field("pageCount"),
      header: t("Pages"),
      className: "text-right",
      cell: (r) => (
        <Link className="hover:underline" to={`/pages?group=${r.id}`}>
          {String(r.pageCount)}
        </Link>
      ),
    },
    { key: "order", sortValue: field("displayOrder"), header: t("Order"), className: "text-right", cell: text("displayOrder") },
  ],
  rowLabel: name,
  api: { get: (id) => `/api/page-groups/${id}`, create: () => "/api/page-groups", update: (id) => `/api/page-groups/${id}`, remove: (id) => `/api/page-groups/${id}` },
  groups: [
    {
      title: t("Information"),
      fields: [
        { name: "name", label: t("Group name"), type: "text", required: true },
        { name: "description", label: t("Description"), type: "textarea" },
        { name: "displayOrder", label: t("Order"), type: "number", hint: t("Lower numbers come first in the group list.") },
      ],
    },
  ],
  defaults: () => ({ name: "", description: "", displayOrder: 0 }),
  deleteDescription: t("Its pages are kept, just without a group."),
}

/** The two lists of the shopper's return form (Sales > Return requests): same shape, own endpoint and translations. */
function returnRequestList(kind: "reason" | "action"): ResourceConfig {
  const reason = kind === "reason"
  return {
    path: `return-request-${kind}s`,
    title: reason ? t("Return reasons") : t("Return actions"),
    description: reason
      ? t("Reasons customers pick when they request a return. With an empty list the form does not ask for a reason.")
      : t("What the customer would like the store to do (replace, repair, refund…). With an empty list the form does not ask."),
    singular: reason ? t("reason") : t("return action"),
    list: () => `/api/return-request-${kind}s`,
    columns: [
      { key: "name", sortValue: name, header: reason ? t("Reason") : t("Return action"), cell: (r) => <span className="font-medium">{name(r)}</span> },
      { key: "order", sortValue: field("displayOrder"), header: t("Order"), className: "text-right", cell: text("displayOrder") },
    ],
    rowLabel: name,
    api: {
      get: (id) => `/api/return-request-${kind}s/${id}`,
      create: () => `/api/return-request-${kind}s`,
      update: (id) => `/api/return-request-${kind}s/${id}`,
      remove: (id) => `/api/return-request-${kind}s/${id}`,
    },
    groups: [
      {
        title: t("Information"),
        fields: [
          { name: "name", label: reason ? t("Reason") : t("Return action"), type: "text", required: true },
          { name: "displayOrder", label: t("Order"), type: "number", hint: t("Lower numbers come first in the list.") },
        ],
      },
    ],
    defaults: () => ({ name: "", displayOrder: 0 }),
    deleteDescription: t("Requests already sent keep what was chosen."),
    rowActions: (r) => (
      <Button variant="ghost" size="sm" render={<Link to={`/translations/return-request-${kind}/${r.id}`} />}>
        {t("Translations")}
      </Button>
    ),
  }
}

export const returnRequestReasons = returnRequestList("reason")
export const returnRequestActions = returnRequestList("action")

export const RESOURCES = [
  productAttributeGroups,
  productAttributes,
  productOptions,
  taxClasses,
  taxRates,
  newsCategories,
  contactAreas,
  customerGroups,
  countries,
  warehouses,
  suppliers,
  widgetCategories,
  pageCategories,
  pageGroups,
  returnRequestReasons,
  returnRequestActions,
] as ResourceConfig[]
