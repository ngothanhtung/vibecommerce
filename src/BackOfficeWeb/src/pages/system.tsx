import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { FlagDot } from "@/components/status"
import { ArrowLeftIcon, EyeIcon, EyeOffIcon, PlusIcon, SettingsIcon, Trash2Icon, UploadIcon } from "lucide-react"
import { useEffect, useState, type FormEvent } from "react"
import { Link, useParams } from "react-router"
import { toast } from "sonner"
import { api, fetchGrid } from "@/lib/api"
import { useMoney } from "@/lib/format"
import { ConfirmAction } from "@/components/confirm"
import { DataTable, useUrlSort } from "@/components/data-table"
import { EmptyState, ErrorState, Field, PageHeader, Section, SelectInput, SwitchField } from "@/components/common"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Checkbox } from "@/components/ui/checkbox"
import { DialogForm, DialogLoading, useRouteDialog } from "@/components/form-dialog"
import { usePageSize } from "@/lib/ui-store"
import { t } from "@/lib/i18n"
import { NumberInput } from "@/components/number-input"

type Named = { id: number; name: string }

/* =====================================================================
 * Payment providers
 * ===================================================================== */

export type Provider = { id: string; name: string; isEnabled: boolean; configureUrl: string }

export const PAYMENT_CONFIG: Record<string, { api: string; label: string }> = {
  Braintree: { api: "/api/braintree/config", label: "Braintree" },
  Cashfree: { api: "/api/cashfree/config", label: "Cashfree" },
  CoD: { api: "/api/cod/config", label: t("Cash on delivery (COD)") },
  MomoPayment: { api: "/api/momo/config", label: t("MoMo wallet") },
  NganLuong: { api: "/api/ngan-luong/config", label: t("Ngân Lượng") },
  PaypalExpress: { api: "/api/paypal-express/config", label: "PayPal Express" },
  Stripe: { api: "/api/stripe/config", label: "Stripe" },
}

const SHIPPING_LABEL: Record<string, { label: string; description: string; configure?: string }> = {
  FreeShip: { label: t("Free shipping"), description: t("Free shipping on every order.") },
  TableRate: { label: t("Fee from the rate table"), description: t("Fees by area and minimum order value."), configure: "/shipping/table-rate" },
  GHN: { label: "Giao Hàng Nhanh (GHN)", description: t("Book GHN from the order page, print labels, automatic statuses; optionally GHN fees at checkout."), configure: "/shipping/ghn" },
  GrabExpress: { label: "GrabExpress", description: t("Fast in-city delivery by Grab drivers, followed on a map."), configure: "/shipping/grab" },
}

function ProviderList({ kind }: { kind: "payments" | "shipping" }) {
  const queryClient = useQueryClient()
  const base = kind === "payments" ? "/api/payments-providers" : "/api/shipping-providers"
  const query = useQuery({ queryKey: [kind, "providers"], queryFn: () => api<Provider[]>(base) })
  const toggle = useMutation({
    mutationFn: (p: Provider) => api(`${base}/${p.id}/${p.isEnabled ? "disable" : "enable"}`, { method: "POST" }),
    onSuccess: (_, p) => {
      toast.success(p.isEnabled ? t("Turned off {0}", [p.name]) : t("Turned on {0}", [p.name]))
      queryClient.invalidateQueries({ queryKey: [kind, "providers"] })
    },
  })
  if (query.error) return <ErrorState error={query.error} />
  return (
    <DataTable
      caption={kind === "payments" ? t("Payment gateways") : t("Shipping methods")}
      rows={query.data}
      isLoading={query.isLoading}
      getRowKey={(p) => p.id}
      empty={<EmptyState title={t("No modules installed")} />}
      columns={[
        {
          key: "name", sortValue: (p) => (kind === "payments" ? PAYMENT_CONFIG[p.id]?.label : SHIPPING_LABEL[p.id]?.label) ?? p.name,
          header: t("Name"),
          cell: (p) => {
            const label = kind === "payments" ? PAYMENT_CONFIG[p.id]?.label : SHIPPING_LABEL[p.id]?.label
            return (
              <div>
                <span className="font-medium">{label ?? p.name}</span>
                {kind === "shipping" && SHIPPING_LABEL[p.id] ? <span className="block text-xs text-muted-foreground">{SHIPPING_LABEL[p.id].description}</span> : null}
              </div>
            )
          },
        },
        { key: "status", sortValue: (p) => p.isEnabled, header: t("Status"), cell: (p) => <FlagDot on={p.isEnabled} onLabel={t("Enabled")} offLabel={t("Not enabled")} /> },
        {
          key: "actions",
          header: <span className="sr-only">{t("Actions")}</span>,
          className: "w-px whitespace-nowrap text-right",
          cell: (p) => {
            const configure = kind === "payments" ? (PAYMENT_CONFIG[p.id] ? `/payments/${p.id}` : null) : SHIPPING_LABEL[p.id]?.configure ?? null
            return (
              <div className="flex items-center justify-end gap-3">
                {configure ? (
                  <Button variant="outline" size="sm" render={<Link to={configure} />}>
                    <SettingsIcon aria-hidden /> {t("Configure")}
                  </Button>
                ) : null}
                <Switch aria-label={`${p.isEnabled ? t("Off") : t("On")} ${p.name}`} checked={p.isEnabled} disabled={toggle.isPending} onCheckedChange={() => toggle.mutate(p)} />
              </div>
            )
          },
        },
      ]}
    />
  )
}

export function PaymentProvidersPage() {
  return (
    <>
      <PageHeader title={t("Payment")} description={t("Turn on the payment methods customers can choose at checkout and enter their connection details.")} />
      <ProviderList kind="payments" />
    </>
  )
}

export function ShippingProvidersPage() {
  return (
    <>
      <PageHeader
        title={t("Shipping")}
        description={t("Shipping methods shoppers pick at checkout and the connected carriers (GHN, Grab).")}
        actions={
          <Button variant="outline" render={<Link to="/shipping/settings" />}>
            {t("Delivery and map settings")}
          </Button>
        }
      />
      <ProviderList kind="shipping" />
    </>
  )
}

const FIELD_LABEL: Record<string, string> = {
  publicKey: "Public key",
  privateKey: "Private key",
  merchantId: "Merchant ID",
  merchantPassword: t("Merchant password"),
  isProduction: t("Live mode (production)"),
  isSandbox: t("Test mode (sandbox)"),
  minOrderValue: t("Minimum order value"),
  maxOrderValue: t("Maximum order value"),
  paymentFee: t("Payment fee"),
  partnerCode: "Partner code",
  accessKey: "Access key",
  secretKey: "Secret key",
  clientId: "Client ID",
  clientSecret: "Client secret",
  currencyCode: t("PayPal currency (e.g. USD; empty = store currency)"),
  exchangeRate: t("Exchange rate (1 store currency unit = ? PayPal currency)"),
  receiverEmail: t("Receiving email"),
  appId: "App ID",
  returnURL: t("Return URL"),
  notifyURL: t("Notification URL"),
  paymentModes: t("Payment method"),
}
// Derived values the API returns but does not store.
const READ_ONLY = new Set(["environment", "environmentUrlPart"])
const isSecret = (key: string) => /secret|private|password/i.test(key)
const NUMERIC_KEYS = new Set(["minOrderValue", "maxOrderValue", "paymentFee", "merchantId", "exchangeRate"])

function SecretInput({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  const [shown, setShown] = useState(false)
  return (
    <div className="flex gap-1">
      <Input id={id} type={shown ? "text" : "password"} autoComplete="off" className="font-mono" value={value} onChange={(e) => onChange(e.target.value)} />
      <Button type="button" variant="outline" size="icon" aria-label={shown ? t("Hide values") : t("Show values")} onClick={() => setShown(!shown)}>
        {shown ? <EyeOffIcon /> : <EyeIcon />}
      </Button>
    </div>
  )
}

export function PaymentConfigPage() {
  const { provider = "" } = useParams()
  const { close } = useRouteDialog()
  const spec = PAYMENT_CONFIG[provider]
  const query = useQuery({ queryKey: ["payment-config", provider], queryFn: () => api<Record<string, unknown>>(spec.api), enabled: !!spec })
  const [values, setValues] = useState<Record<string, unknown>>({})
  useEffect(() => {
    if (query.data) setValues(query.data)
  }, [query.data])
  const save = useMutation({
    mutationFn: () => api(spec.api, { method: "PUT", json: Object.fromEntries(Object.entries(values).filter(([k]) => !READ_ONLY.has(k))) }),
    onSuccess: () => {
      toast.success(t("Saved the {0} configuration", [spec.label]))
      close()
    },
  })
  if (!spec) return <DialogLoading title={t("Payment gateway not found")} error={new Error(t("The payment gateway does not exist."))} />
  if (!query.data) return <DialogLoading title={spec.label} error={query.error} />
  const keys = Object.keys(query.data).filter((k) => !READ_ONLY.has(k))

  return (
    <DialogForm
      title={spec.label}
      description={t("Connection details come from the payment gateway's dashboard. Secret keys are stored in the store settings.")}
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        save.mutate()
      }}
      submitting={save.isPending}
      submitLabel={t("Save configuration")}
    >
      <Section title={t("Configure")}>
        {keys.map((key) => {
          const id = `pc-${key}`
          const label = FIELD_LABEL[key] ?? key
          const value = values[key]
          if (typeof query.data[key] === "boolean") {
            return (
              <SwitchField key={key} id={id} label={label} checked={Boolean(value)} onCheckedChange={(v) => setValues({ ...values, [key]: v })} />
            )
          }
          if (typeof query.data[key] === "number" || NUMERIC_KEYS.has(key)) {
            return (
              <Field key={key} label={label} htmlFor={id}>
                <NumberInput id={id} decimals={8} grouping={key !== "merchantId"} value={value === null || value === undefined || value === "" ? null : Number(value)} onValueChange={(v) => setValues({ ...values, [key]: v })} />
              </Field>
            )
          }
          return (
            <Field key={key} label={label} htmlFor={id}>
              {isSecret(key) ? (
                <SecretInput id={id} value={(value as string) ?? ""} onChange={(v) => setValues({ ...values, [key]: v })} />
              ) : (
                <Input id={id} value={(value as string) ?? ""} onChange={(e) => setValues({ ...values, [key]: e.target.value })} />
              )}
            </Field>
          )
        })}
      </Section>
    </DialogForm>
  )
}

/* =====================================================================
 * Shipping: table rate
 * ===================================================================== */

type PriceDestination = {
  id: number
  countryId: string
  countryName: string
  stateOrProvinceId: number | null
  stateOrProvinceName: string | null
  districtId: number | null
  districtName: string | null
  zipCode: string | null
  note: string | null
  minOrderSubtotal: number
  shippingPrice: number
}

const EMPTY_RATE = { countryId: "VN", stateOrProvinceId: null as number | null, districtId: null as number | null, zipCode: "", note: "", minOrderSubtotal: 0, shippingPrice: 0 }

export function TableRatePage() {
  const money = useMoney()
  const queryClient = useQueryClient()
  const rates = useQuery({ queryKey: ["table-rates"], queryFn: () => api<PriceDestination[]>("/api/shippings/table-rate/price-destinations") })
  const countries = useQuery({ queryKey: ["countries-shipping"], queryFn: () => api<{ id: string; name: string }[]>("/api/countries?shippingEnabled=true") })
  const [draft, setDraft] = useState(EMPTY_RATE)
  const [editing, setEditing] = useState<number | null>(null)
  const states = useQuery({ queryKey: ["states", draft.countryId], queryFn: () => api<Named[]>(`/api/countries/${draft.countryId}/states-provinces`), enabled: !!draft.countryId })
  const districts = useQuery({ queryKey: ["districts", draft.stateOrProvinceId], queryFn: () => api<Named[]>(`/api/states-provinces/${draft.stateOrProvinceId}/districts`), enabled: !!draft.stateOrProvinceId })

  const save = useMutation({
    mutationFn: () =>
      editing ? api(`/api/shippings/table-rate/price-destinations/${editing}`, { method: "PUT", json: { ...draft, id: editing } }) : api("/api/shippings/table-rate/price-destinations", { method: "POST", json: draft }),
    onSuccess: () => {
      toast.success(editing ? t("Rate saved") : t("Rate added"))
      setDraft(EMPTY_RATE)
      setEditing(null)
      queryClient.invalidateQueries({ queryKey: ["table-rates"] })
    },
  })
  const remove = useMutation({
    mutationFn: (r: PriceDestination) => api(`/api/shippings/table-rate/price-destinations/${r.id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success(t("Rate deleted"))
      queryClient.invalidateQueries({ queryKey: ["table-rates"] })
    },
  })

  return (
    <>
      <PageHeader
        title={t("Table-rate shipping")}
        description={t("The fee applies when the shipping address matches the area and the order reaches the minimum value. More specific areas (ward) take priority.")}
        actions={
          <Button variant="outline" render={<Link to="/shipping" />}>
            <ArrowLeftIcon aria-hidden /> {t("Shipping")}
          </Button>
        }
      />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        {rates.error ? (
          <ErrorState error={rates.error} />
        ) : (
          <DataTable
            caption={t("Shipping rate table")}
            rows={rates.data}
            isLoading={rates.isLoading}
            getRowKey={(r) => r.id}
            empty={<EmptyState title={t("No rates yet")} description={t("Add a rate in the side panel.")} />}
            columns={[
              { key: "area", sortValue: (r) => [r.countryName, r.stateOrProvinceName, r.districtName].filter(Boolean).join(" "), header: t("Area"), cell: (r) => [r.districtName, r.stateOrProvinceName, r.countryName].filter(Boolean).join(", ") + (r.zipCode ? ` (${r.zipCode})` : "") },
              { key: "min", sortValue: (r) => r.minOrderSubtotal, header: t("Orders from"), className: "text-right", cell: (r) => money(r.minOrderSubtotal) },
              { key: "price", sortValue: (r) => r.shippingPrice, header: t("Fee"), className: "text-right font-medium", cell: (r) => money(r.shippingPrice) },
              { key: "note", header: t("Note"), className: "text-muted-foreground", cell: (r) => r.note ?? "" },
              {
                key: "actions",
                header: <span className="sr-only">{t("Actions")}</span>,
                className: "w-px whitespace-nowrap text-right",
                cell: (r) => (
                  <div className="flex justify-end gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setEditing(r.id)
                        setDraft({ countryId: r.countryId, stateOrProvinceId: r.stateOrProvinceId, districtId: r.districtId, zipCode: r.zipCode ?? "", note: r.note ?? "", minOrderSubtotal: r.minOrderSubtotal, shippingPrice: r.shippingPrice })
                      }}
                    >
                      {t("Edit")}
                    </Button>
                    <ConfirmAction
                      trigger={
                        <Button variant="ghost" size="icon-sm" aria-label={t("Delete rate")} className="text-destructive hover:text-destructive">
                          <Trash2Icon />
                        </Button>
                      }
                      title={t("Delete this rate?")}
                      description={t("This area will no longer have a table rate.")}
                      confirmLabel={t("Delete")}
                      onConfirm={() => remove.mutateAsync(r)}
                    />
                  </div>
                ),
              },
            ]}
          />
        )}
        <Section title={editing ? t("Edit rate") : t("Add rate")} className="content-start">
          <form
            className="grid gap-3"
            onSubmit={(e) => {
              e.preventDefault()
              save.mutate()
            }}
          >
            <Field label={t("Country")} htmlFor="tr-country">
              <SelectInput
                id="tr-country"
                className="w-full"
                value={draft.countryId}
                onValueChange={(value) => setDraft({ ...draft, countryId: value, stateOrProvinceId: null, districtId: null })}
                options={(countries.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
              />
            </Field>
            <Field label={t("State / province")} htmlFor="tr-state">
              <SelectInput
                id="tr-state"
                className="w-full"
                value={draft.stateOrProvinceId}
                onValueChange={(value) => setDraft({ ...draft, stateOrProvinceId: value ? Number(value) : null, districtId: null })}
                clearLabel={t("All")}
                options={(states.data ?? []).map((s) => ({ value: s.id, label: s.name }))}
              />
            </Field>
            <Field label={t("Ward / commune")} htmlFor="tr-district">
              <SelectInput
                id="tr-district"
                className="w-full"
                value={draft.districtId}
                onValueChange={(value) => setDraft({ ...draft, districtId: value ? Number(value) : null })}
                clearLabel={t("All")}
                options={(districts.data ?? []).map((d) => ({ value: d.id, label: d.name }))}
              />
            </Field>
            <Field label={t("Postal code")} htmlFor="tr-zip">
              <Input id="tr-zip" value={draft.zipCode} onChange={(e) => setDraft({ ...draft, zipCode: e.target.value })} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t("Minimum order")} htmlFor="tr-min">
                <NumberInput money id="tr-min" value={draft.minOrderSubtotal} onValueChange={(v) => setDraft({ ...draft, minOrderSubtotal: v ?? 0 })} />
              </Field>
              <Field label={t("Shipping fee")} htmlFor="tr-price">
                <NumberInput money id="tr-price" value={draft.shippingPrice} onValueChange={(v) => setDraft({ ...draft, shippingPrice: v ?? 0 })} />
              </Field>
            </div>
            <Field label={t("Note")} htmlFor="tr-note">
              <Input id="tr-note" value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} />
            </Field>
            <div className="flex gap-2">
              <Button type="submit" disabled={save.isPending}>
                {editing ? t("Save") : (
                  <>
                    <PlusIcon aria-hidden /> {t("Add")}
                  </>
                )}
              </Button>
              {editing ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setEditing(null)
                    setDraft(EMPTY_RATE)
                  }}
                >
                  {t("Cancel")}
                </Button>
              ) : null}
            </div>
          </form>
        </Section>
      </div>
    </>
  )
}

/* =====================================================================
 * Tax rates: CSV import
 * ===================================================================== */

export function TaxRateImportPage() {
  const queryClient = useQueryClient()
  const [file, setFile] = useState<File | null>(null)
  const [includeHeader, setIncludeHeader] = useState(true)
  const [delimiter, setDelimiter] = useState(",")
  const upload = useMutation({
    mutationFn: () => {
      const form = new FormData()
      form.append("csvFile", file!)
      form.append("includeHeader", String(includeHeader))
      form.append("csvDelimiter", delimiter)
      return api("/api/tax-rates/import", { method: "POST", form })
    },
    onSuccess: () => {
      toast.success(t("Tax rates imported"))
      setFile(null)
      queryClient.invalidateQueries({ queryKey: ["tax-rates"] })
    },
  })
  return (
    <div className="max-w-2xl">
      <PageHeader
        title={t("Import tax rates from CSV")}
        description={t("Each row: TaxClassId, CountryId, StateOrProvinceName, ZipCode, Rate. Tax rates are added; existing rows are not overwritten.")}
        actions={
          <>
            <Button variant="outline" render={<a href="/api/tax-rates/export" />}>
              {t("Download a sample file (current rates)")}
            </Button>
            <Button variant="outline" render={<Link to="/tax-rates" />}>
              <ArrowLeftIcon aria-hidden /> {t("Back")}
            </Button>
          </>
        }
      />
      <Section title="File CSV">
        <Field label={t("Choose file")} htmlFor="csv">
          <Input id="csv" type="file" accept=".csv,text/csv" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </Field>
        <SwitchField id="csv-header" label={t("First row is the column headers")} checked={includeHeader} onCheckedChange={setIncludeHeader} />
        <Field label={t("Delimiter")} htmlFor="csv-delim">
          <SelectInput
            id="csv-delim"
            className="w-full"
            value={delimiter}
            onValueChange={setDelimiter}
            options={[
              { value: ",", label: t("Comma (,)") },
              { value: ";", label: t("Semicolon (;)") },
              { value: "\t", label: "Tab" },
            ]}
          />
        </Field>
        <div>
          <Button disabled={!file || upload.isPending} onClick={() => upload.mutate()}>
            <UploadIcon aria-hidden /> {upload.isPending ? t("Importing…") : t("Import tax rates")}
          </Button>
        </div>
      </Section>
    </div>
  )
}

/* =====================================================================
 * Warehouse: which products are stocked in a warehouse
 * ===================================================================== */

type WarehouseProduct = { id: number; name: string; sku: string | null; quantity: number | null; isExistInWarehouse: boolean }

export function WarehouseProductsPage() {
  const { warehouseId } = useParams()
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [term, setTerm] = useState("")
  const [search, setSearch] = useState("")
  const [selected, setSelected] = useState<number[]>([])
  const warehouse = useQuery({ queryKey: ["warehouses", "detail", warehouseId], queryFn: () => api<{ name: string }>(`/api/warehouses/${warehouseId}`) })
  const [sort, setSort] = useUrlSort(undefined, () => setPage(1))
  const pageSize = usePageSize()
  const query = useQuery({
    queryKey: ["warehouse-products", warehouseId, page, pageSize, sort, search],
    queryFn: () => fetchGrid<WarehouseProduct>(`/api/warehouses/${warehouseId}/products`, { page, pageSize, sort, search: { Name: search } }),
    placeholderData: keepPreviousData,
  })
  const add = useMutation({
    mutationFn: (ids: number[] | "all") =>
      ids === "all" ? api(`/api/warehouses/${warehouseId}/add-all-products`, { method: "POST" }) : api(`/api/warehouses/${warehouseId}/add-products`, { method: "POST", json: ids }),
    onSuccess: () => {
      toast.success(t("Products added to the warehouse"))
      setSelected([])
      queryClient.invalidateQueries({ queryKey: ["warehouse-products", warehouseId] })
    },
  })

  return (
    <>
      <PageHeader
        title={t("Products in warehouse {0}", [warehouse.data?.name ?? ""])}
        description={t("Only products already in the warehouse can have their stock adjusted and be shipped from it.")}
        actions={
          <>
            <Button variant="outline" render={<Link to="/warehouses" />}>
              <ArrowLeftIcon aria-hidden /> {t("Warehouses")}
            </Button>
            <Button variant="outline" disabled={add.isPending} onClick={() => add.mutate("all")}>
              {t("Add all products")}
            </Button>
            <Button disabled={!selected.length || add.isPending} onClick={() => add.mutate(selected)}>
              {t("Add")}{" "}{selected.length || ""}{" "}{t("selected products")}
            </Button>
          </>
        }
      />
      <form
        className="mb-4 flex gap-2"
        role="search"
        onSubmit={(e) => {
          e.preventDefault()
          setPage(1)
          setSearch(term.trim())
        }}
      >
        <Input aria-label={t("Find products")} placeholder={t("Search by name…")} className="max-w-sm" value={term} onChange={(e) => setTerm(e.target.value)} />
        <Button type="submit" variant="secondary">
          {t("Search")}
        </Button>
      </form>
      {query.error ? (
        <ErrorState error={query.error} />
      ) : (
        <DataTable
          caption={t("Products in warehouse")}
          sort={sort}
          onSortChange={setSort}
          rows={query.data?.items}
          isLoading={query.isLoading}
          getRowKey={(r) => r.id}
          empty={<EmptyState title={t("No products")} />}
          page={page}
          pageCount={query.data?.numberOfPages}
          total={query.data?.totalRecord}
          onPageChange={setPage}
          columns={[
            {
              key: "pick",
              header: <span className="sr-only">{t("Select")}</span>,
              className: "w-10",
              cell: (r) =>
                r.isExistInWarehouse ? null : (
                  <Checkbox
                    aria-label={t("Choose {0}", [r.name])}
                    checked={selected.includes(r.id)}
                    onCheckedChange={(checked) => setSelected(checked ? [...selected, r.id] : selected.filter((x) => x !== r.id))}
                  />
                ),
            },
            { key: "name", sortKey: "Name", header: t("Products"), cell: (r) => <span className="font-medium">{r.name}</span> },
            { key: "sku", sortKey: "Sku", header: "SKU", className: "text-muted-foreground", cell: (r) => r.sku ?? "—" },
            { key: "in", header: t("In warehouse"), cell: (r) => <FlagDot on={r.isExistInWarehouse} onLabel={t("Yes")} offLabel={t("None yet")} /> },
            { key: "qty", sortKey: "Quantity", header: t("On hand"), className: "text-right tabular-nums", cell: (r) => (r.isExistInWarehouse ? r.quantity ?? 0 : "—") },
          ]}
        />
      )}
    </>
  )
}
