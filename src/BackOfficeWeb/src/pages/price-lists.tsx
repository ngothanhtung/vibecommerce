import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ListPlusIcon, PlusIcon, Trash2Icon, XIcon } from "lucide-react"
import { useMemo, useState, type FormEvent } from "react"
import { Link, useParams } from "react-router"
import { toast } from "sonner"
import { api } from "@/lib/api"
import { formatDate, useMoney } from "@/lib/format"
import { locale, t } from "@/lib/i18n"
import { Can, useCan } from "@/lib/session"
import { usePageSize } from "@/lib/ui-store"
import { EmptyState, ErrorState, Field, PageHeader, Section, SwitchField } from "@/components/common"
import { ConfirmAction } from "@/components/confirm"
import { DataTable } from "@/components/data-table"
import { SearchInput } from "@/components/data-filter"
import { DateTimePicker } from "@/components/date-picker"
import { DetailBody, DetailSection } from "@/components/detail-section"
import { DialogForm, DialogLoading, useRouteDialog } from "@/components/form-dialog"
import { NumberInput } from "@/components/number-input"
import { PercentButton, SheetHint, SheetToolbar, useSheet } from "@/components/sheet"
import { Button } from "@/components/ui/button"
import { Field as UiField, FieldContent, FieldDescription, FieldError, FieldLabel, FieldTitle } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Textarea } from "@/components/ui/textarea"
import { NamedPicker, RuleStatus } from "@/pages/discounts"
import { ProductPickerDialog, ProductThumb } from "@/pages/products/linked-products"
import type { ProductLink } from "@/pages/products/parts"

/*
  Price lists: prices of chosen products for customer groups (wholesale, VIP) or for everyone (a sale), optionally for
  a limited time. The customer always pays the lowest price they can get, so a list never makes a product dearer.
*/

type Period = { isActive: boolean; startOn: string | null; endOn: string | null }
type PriceListRow = Period & { id: number; name: string; isForEveryone: boolean; customerGroups: string[]; itemCount: number }

const period = (r: Period) => (r.startOn || r.endOn ? `${r.startOn ? formatDate(r.startOn) : "…"} – ${r.endOn ? formatDate(r.endOn) : "…"}` : t("Unlimited"))
const audience = (r: { isForEveryone: boolean; customerGroups: string[] }) => (r.isForEveryone ? t("Every customer") : r.customerGroups.join(", ") || "—")

export function PriceListPage() {
  const queryClient = useQueryClient()
  const [now] = useState(() => Date.now())
  const query = useQuery({ queryKey: ["price-lists"], queryFn: () => api<PriceListRow[]>("/api/price-lists") })
  const remove = useMutation({
    mutationFn: (r: PriceListRow) => api(`/api/price-lists/${r.id}`, { method: "DELETE" }),
    onSuccess: (_, r) => {
      toast.success(t("Deleted “{0}”", [r.name]))
      queryClient.invalidateQueries({ queryKey: ["price-lists"] })
    },
  })
  const add = (
    <Can permission="discounts.manage">
      <Button render={<Link to="/price-lists/new" />}>
        <PlusIcon aria-hidden /> {t("Add price list")}
      </Button>
    </Can>
  )
  return (
    <>
      <PageHeader
        title={t("Price lists")}
        description={t("Special prices for dealers, VIP customers or a sale. Customers always pay the lowest price they can get.")}
        actions={add}
      />
      {query.error ? (
        <ErrorState error={query.error} />
      ) : (
        <DataTable
          caption={t("Price lists")}
          rows={query.data}
          isLoading={query.isLoading}
          getRowKey={(r) => r.id}
          rowHref={(r) => `/price-lists/${r.id}`}
          empty={<EmptyState title={t("No price lists yet")} description={t("Everyone buys at the price of the product.")} action={add} />}
          columns={[
            { key: "name", sortValue: (r) => r.name, header: t("Name"), cell: (r) => <span className="font-medium">{r.name}</span> },
            { key: "audience", sortValue: audience, header: t("For"), cell: audience },
            { key: "items", sortValue: (r) => r.itemCount, header: t("Prices"), className: "text-right tabular-nums", cell: (r) => r.itemCount.toLocaleString(locale) },
            { key: "period", sortValue: (r) => r.startOn, header: t("Time"), className: "text-muted-foreground whitespace-nowrap", cell: period },
            { key: "status", sortValue: (r) => r.isActive, header: t("Status"), cell: (r) => <RuleStatus rule={r} now={now} /> },
            {
              key: "actions",
              header: <span className="sr-only">{t("Actions")}</span>,
              className: "w-12 text-right",
              cell: (r) => (
                <Can permission="discounts.manage">
                  <ConfirmAction
                    trigger={
                      <Button variant="ghost" size="icon-sm" aria-label={t("Delete {0}", [r.name])} className="text-destructive hover:text-destructive">
                        <Trash2Icon />
                      </Button>
                    }
                    title={t("Delete “{0}”?", [r.name])}
                    description={t("The products go back to their other prices. Orders already placed do not change.")}
                    confirmLabel={t("Delete")}
                    onConfirm={() => remove.mutateAsync(r)}
                  />
                </Can>
              ),
            },
          ]}
        />
      )}
    </>
  )
}

/* ---------- Add / edit ---------- */

type PriceListForm = Period & {
  id: number
  name: string
  description: string | null
  isForEveryone: boolean
  customerGroupIds: number[]
  items: { productId: number; price: number }[]
}
type PricedVariant = { id: number; name: string; sku: string | null; price: number; sellingPrice: number }
type PricedProduct = PricedVariant & { isPublished: boolean; thumbnailImageUrl: string | null; variants: PricedVariant[] }

const EMPTY: PriceListForm = { id: 0, name: "", description: "", isActive: true, startOn: null, endOn: null, isForEveryone: false, customerGroupIds: [], items: [] }

export function PriceListFormPage() {
  const { id } = useParams()
  const isNew = !id || id === "new"
  const detail = useQuery({ queryKey: ["price-lists", id], queryFn: () => api<{ form: PriceListForm; products: PricedProduct[] }>(`/api/price-lists/${id}`), enabled: !isNew })
  if (isNew) return <PriceListEditor initial={EMPTY} initialProducts={[]} />
  if (!detail.data) return <DialogLoading title={t("Price lists")} error={detail.error} />
  return <PriceListEditor key={detail.dataUpdatedAt} initial={detail.data.form} initialProducts={detail.data.products} />
}

type Row = PricedVariant & { product: PricedProduct; isVariant: boolean }

const rowsOf = (products: PricedProduct[]): Row[] =>
  products.flatMap((p) => [{ ...p, product: p, isVariant: false }, ...p.variants.map((v) => ({ ...v, product: p, isVariant: true }))])

const PRICE = [{ key: "price", clearable: true }]
const fold = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/đ/gi, "d").toLowerCase()

function PriceListEditor({ initial, initialProducts }: { initial: PriceListForm; initialProducts: PricedProduct[] }) {
  const isNew = initial.id === 0
  const money = useMoney()
  const canManage = useCan()("discounts.manage")
  const { close } = useRouteDialog()
  const queryClient = useQueryClient()
  const [form, setForm] = useState(initial)
  const [products, setProducts] = useState(initialProducts)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [picking, setPicking] = useState(false)
  const [q, setQ] = useState("")
  const [page, setPage] = useState(1)
  const pageSize = usePageSize()
  const groups = useQuery({ queryKey: ["customer-groups", "all"], queryFn: () => api<{ id: number; name: string }[]>("/api/customergroups") })
  const set = <K extends keyof PriceListForm>(key: K, value: PriceListForm[K]) => setForm((f) => ({ ...f, [key]: value }))

  const saved = useMemo(() => new Map(initial.items.map((x) => [x.productId, x.price])), [initial])
  const all = rowsOf(products)
  const term = fold(q.trim())
  const found = term ? all.filter((r) => fold(`${r.product.name} ${r.product.sku ?? ""} ${r.name} ${r.sku ?? ""}`).includes(term)) : all
  const pageCount = Math.max(1, Math.ceil(found.length / pageSize))
  const current = Math.min(page, pageCount)
  const rows = found.slice((current - 1) * pageSize, current * pageSize)
  const sheet = useSheet({ rows: rows.map((r) => r.id), columns: PRICE, initial: (id) => saved.get(id) ?? null })
  /** The price a row ends up with: its own, or for a variant the one of its product. */
  const listPrice = (r: Row) => sheet.value(r.id, "price") ?? (r.isVariant ? sheet.value(r.product.id, "price") : null)

  const load = useMutation({
    mutationFn: async (next: ProductLink[]) => {
      const keep = new Set(next.map((x) => x.id))
      const known = new Set(products.map((x) => x.id))
      const added = [...keep].filter((id) => !known.has(id))
      const loaded = added.length ? await api<PricedProduct[]>(`/api/price-lists/products?${added.map((id) => `ids=${id}`).join("&")}`) : []
      return [...products.filter((x) => keep.has(x.id)), ...loaded]
    },
    onSuccess: (next) => {
      setProducts(next)
      setPicking(false)
    },
  })

  const save = useMutation({
    mutationFn: () => {
      const items = all.flatMap((r) => {
        const price = sheet.value(r.id, "price")
        return price === null ? [] : [{ productId: r.id, price }]
      })
      return isNew ? api("/api/price-lists", { method: "POST", json: { ...form, items } }) : api(`/api/price-lists/${form.id}`, { method: "PUT", json: { ...form, items } })
    },
    onSuccess: () => {
      toast.success(isNew ? t("Added “{0}”", [form.name]) : t("Saved “{0}”", [form.name]))
      queryClient.invalidateQueries({ queryKey: ["price-lists"] })
      queryClient.invalidateQueries({ queryKey: ["product-discounts"] })
      close()
    },
  })

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const next: Record<string, string> = {}
    if (!form.name.trim()) next.name = t("Enter a name for the price list.")
    if (!form.isForEveryone && !form.customerGroupIds.length) next.groups = t("Pick at least one customer group, or apply it to everyone.")
    if (form.startOn && form.endOn && form.endOn <= form.startOn) next.endOn = t("The end date must be after the start date.")
    const without = products.find((p) => rowsOf([p]).every((r) => sheet.value(r.id, "price") === null))
    if (without) next.products = t("Enter a price for “{0}” or remove this product from the price list.", [without.name])
    else if (all.some((r) => sheet.value(r.id, "price") === 0)) next.products = t("Prices on a price list must be greater than 0.")
    setErrors(next)
    if (!Object.keys(next).length) save.mutate()
  }

  const setAudience = (value: string) => set("isForEveryone", value === "everyone")
  return (
    <DialogForm title={isNew ? t("Add price list") : form.name || t("Price lists")} onSubmit={submit} submitting={save.isPending} submitDisabled={!canManage} submitLabel={isNew ? t("Add") : t("Save changes")}>
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <Section title={t("Information")}>
          <Field label={t("Price list name")} htmlFor="pl-name" required error={errors.name} hint={t("Only staff see it, for example “Wholesale level 1”.")}>
            <Input id="pl-name" value={form.name} maxLength={450} onChange={(e) => set("name", e.target.value)} />
          </Field>
          <Field label={t("Staff notes")} htmlFor="pl-note">
            <Textarea id="pl-note" rows={2} maxLength={1000} value={form.description ?? ""} onChange={(e) => set("description", e.target.value)} />
          </Field>
          <SwitchField id="pl-active" label={t("Enabled")} checked={form.isActive} onCheckedChange={(v) => set("isActive", v)} />
          <Field label={t("Start")} htmlFor="pl-start" hint={t("Leave empty to start now.")}>
            <DateTimePicker id="pl-start" value={form.startOn} onChange={(v) => set("startOn", v)} />
          </Field>
          <Field label={t("End")} htmlFor="pl-end" error={errors.endOn} hint={t("Leave empty if it never expires.")}>
            <DateTimePicker id="pl-end" value={form.endOn} defaultTime="23:59" invalid={!!errors.endOn} onChange={(v) => set("endOn", v)} />
          </Field>
        </Section>

        <Section title={t("For")}>
          <RadioGroup aria-label={t("For")} value={form.isForEveryone ? "everyone" : "groups"} onValueChange={setAudience}>
            <AudienceChoice value="groups" title={t("Customer groups")} description={t("For example dealers, wholesale or VIP customers. They see these prices once signed in.")} />
            <AudienceChoice value="everyone" title={t("Every customer")} description={t("A sale: it also applies to visitors who are not signed in and at the counter.")} />
          </RadioGroup>
          {form.isForEveryone ? null : (
            <Field label={t("Group")} required error={errors.groups}>
              <NamedPicker
                label={t("Pick customer groups")}
                options={groups.data ?? []}
                value={(groups.data ?? []).filter((g) => form.customerGroupIds.includes(g.id))}
                onChange={(v) => set("customerGroupIds", v.map((g) => g.id))}
                placeholder={t("Pick customer groups")}
              />
            </Field>
          )}
        </Section>

        <div className="grid min-w-0 gap-2 xl:col-span-2">
          <DetailSection
            title={t("Product prices")}
            description={t("The price of a product counts for all its variants; enter a price on a variant's row if that one differs.")}
            actions={
              <Button type="button" variant="outline" size="sm" onClick={() => setPicking(true)}>
                <ListPlusIcon aria-hidden /> {t("Choose products")}
              </Button>
            }
          >
            {products.length ? (
              <DetailBody className="grid min-w-0 gap-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <SearchInput
                    label={t("Search the price list")}
                    placeholder={t("Name or SKU…")}
                    value={q}
                    onChange={(value) => {
                      setQ(value)
                      setPage(1)
                    }}
                  />
                  <SheetToolbar sheet={sheet}>
                    <PercentButton
                      label={t("Set prices by %")}
                      description={t("Works out the price of every product on the list from its current price, replacing the prices entered.")}
                      initialPercent={-10}
                      onApply={(reprice) => sheet.change(all.map((r) => ({ row: r.id, column: "price", value: reprice(r.sellingPrice) })))}
                    />
                  </SheetToolbar>
                </div>
                <DataTable
                  caption={t("Product prices")}
                  rows={rows}
                  getRowKey={(r) => r.id}
                  page={current}
                  pageCount={pageCount}
                  total={found.length}
                  onPageChange={setPage}
                  empty={<EmptyState title={t("Nothing found.")} />}
                  columns={[
                    {
                      key: "name",
                      header: t("Products"),
                      cell: (r) =>
                        r.isVariant ? (
                          <div className="pl-12">
                            {r.name}
                            {r.sku ? <div className="text-xs text-muted-foreground">{r.sku}</div> : null}
                          </div>
                        ) : (
                          <div className="flex items-center gap-3">
                            <ProductThumb url={r.product.thumbnailImageUrl} />
                            <div>
                              <span className="font-medium">{r.name}</span>
                              <div className="text-xs text-muted-foreground">{[r.sku, r.product.variants.length ? t("{0} variants", [r.product.variants.length]) : null].filter(Boolean).join(" · ")}</div>
                            </div>
                          </div>
                        ),
                    },
                    {
                      key: "selling",
                      header: t("Current selling price"),
                      className: "text-right tabular-nums",
                      cell: (r) => (
                        <>
                          {money(r.sellingPrice)}
                          {r.sellingPrice < r.price ? <span className="block text-xs text-muted-foreground line-through">{money(r.price)}</span> : null}
                        </>
                      ),
                    },
                    {
                      key: "price",
                      header: t("List price"),
                      className: "w-44",
                      cell: (r) => (
                        <NumberInput
                          {...sheet.cell(r.id, "price")}
                          aria-label={t("List price of {0}", [r.name])}
                          placeholder={r.isVariant && listPrice(r) !== null ? money(listPrice(r)) : undefined}
                        />
                      ),
                    },
                    { key: "change", header: t("Difference"), className: "w-32 text-right tabular-nums", cell: (r) => <Difference selling={r.sellingPrice} list={listPrice(r)} /> },
                    {
                      key: "actions",
                      header: <span className="sr-only">{t("Actions")}</span>,
                      className: "w-12 text-right",
                      cell: (r) =>
                        r.isVariant ? null : (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={t("Remove {0} from the price list", [r.name])}
                            onClick={() => setProducts((list) => list.filter((x) => x.id !== r.id))}
                          >
                            <XIcon />
                          </Button>
                        ),
                    },
                  ]}
                />
                <SheetHint />
              </DetailBody>
            ) : (
              <DetailBody>
                <p className="text-sm text-muted-foreground">{t("No products yet. Click “Choose products” to search and add.")}</p>
              </DetailBody>
            )}
          </DetailSection>
          {errors.products ? <FieldError>{errors.products}</FieldError> : null}
        </div>
      </div>
      <ProductPickerDialog
        open={picking}
        onOpenChange={setPicking}
        title={t("Choose products")}
        description={t("The variants of a product are added with it.")}
        value={products}
        saving={load.isPending}
        onConfirm={(next) => load.mutate(next)}
      />
    </DialogForm>
  )
}

function AudienceChoice({ value, title, description }: { value: string; title: string; description: string }) {
  return (
    <FieldLabel htmlFor={`pl-for-${value}`}>
      <UiField orientation="horizontal">
        <RadioGroupItem value={value} id={`pl-for-${value}`} />
        <FieldContent>
          <FieldTitle>{title}</FieldTitle>
          <FieldDescription>{description}</FieldDescription>
        </FieldContent>
      </UiField>
    </FieldLabel>
  )
}

const percentFormat = new Intl.NumberFormat(locale, { maximumFractionDigits: 1, signDisplay: "exceptZero" })

function Difference({ selling, list }: { selling: number; list: number | null }) {
  if (list === null || selling <= 0) return <span className="text-muted-foreground">—</span>
  if (list >= selling) return <span className="text-xs whitespace-normal text-muted-foreground">{t("Not cheaper: customers pay the product's price")}</span>
  return <>{percentFormat.format((list / selling - 1) * 100)}%</>
}

/* ---------- Product detail ---------- */

type ProductPriceList = Period & { id: number; name: string; isForEveryone: boolean; customerGroups: string[]; minPrice: number; maxPrice: number }

/** The price lists a product is on, for the product detail; nothing when it is on none. */
export function ProductPriceLists({ productId }: { productId: number }) {
  const money = useMoney()
  const can = useCan()
  const [now] = useState(() => Date.now())
  const query = useQuery({
    queryKey: ["price-lists", "product", productId],
    queryFn: () => api<ProductPriceList[]>(`/api/price-lists/by-product/${productId}`),
    enabled: can("discounts.view"),
  })
  if (!query.data?.length) return null
  return (
    <DetailSection title={t("Price lists")} description={t("Special prices of this product for customer groups.")}>
      <ul className="divide-y text-sm">
        {query.data.map((x) => (
          <li key={x.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3">
            <div className="min-w-0">
              <Link className="font-medium hover:underline" to={`/price-lists/${x.id}`}>
                {x.name}
              </Link>
              <p className="text-muted-foreground">{[audience(x), x.startOn || x.endOn ? period(x) : null].filter(Boolean).join(" · ")}</p>
            </div>
            <div className="flex items-center gap-4">
              <RuleStatus rule={x} now={now} />
              <span className="font-medium tabular-nums">{x.minPrice === x.maxPrice ? money(x.minPrice) : `${money(x.minPrice)} – ${money(x.maxPrice)}`}</span>
            </div>
          </li>
        ))}
      </ul>
    </DetailSection>
  )
}
