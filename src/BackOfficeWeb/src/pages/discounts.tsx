import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { HistoryIcon, PlusIcon, Trash2Icon } from "lucide-react"
import { Fragment, useState, type FormEvent } from "react"
import { Link, useParams, useSearchParams } from "react-router"
import { toast } from "sonner"
import { api, fetchGrid } from "@/lib/api"
import { formatDate, useMoney, noteHtml } from "@/lib/format"
import { DataTable, formatSort, parseSort } from "@/components/data-table"
import { EmptyState, ErrorState, Field, PageHeader, Section, SelectInput, SwitchField } from "@/components/common"
import { FilterBar, SearchInput } from "@/components/data-filter"
import { useUrlFilters, type FilterDef } from "@/lib/filters"
import { ConfirmAction } from "@/components/confirm"
import { DialogForm, DialogLoading, useRouteDialog } from "@/components/form-dialog"
import { StatusDot } from "@/components/status"
import { type ProductLink } from "@/pages/products/parts"
import { BuyGetPanels, buyGetLabel } from "@/pages/discount-buy-get"
import { DiscountProductsPanel, TargetsPanel, type TargetOption } from "@/pages/discount-targets"
import { flattenTree, type Category } from "@/pages/products/model"
import { DateTimePicker } from "@/components/date-picker"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { InputGroup, InputGroupAddon } from "@/components/ui/input-group"
import { RichTextEditor } from "@/components/rich-text-editor"
import { Field as UiField, FieldContent, FieldDescription, FieldError, FieldLabel, FieldTitle } from "@/components/ui/field"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from "@/components/ui/combobox"
import { usePageSize } from "@/lib/ui-store"
import { Can } from "@/lib/session"
import { t } from "@/lib/i18n"
import { NumberInput } from "@/components/number-input"

/*
  Discounts (nopCommerce style): what they apply to (order subtotal, order total, products, categories, brands, shipping, buy X get Y), a
  percentage or an amount, an optional coupon, limitation and requirements. The shopper gets the best result:
  inside one type the largest discount or the sum of the cumulative ones; different types add up.
*/

type Named = { id: number; name: string }

const DISCOUNT_TYPES: { value: number; label: string; description: string }[] = [
  { value: 20, label: t("Assigned to order subtotal"), description: t("Taken off the order's goods (after product-level discounts), shipping not included.") },
  { value: 1, label: t("Assigned to order total"), description: t("Taken off the amount to pay: discounted goods plus shipping. In the cart, before shipping is known, only the goods count.") },
  { value: 2, label: t("Assigned to products"), description: t("Only the selected products (including all their variants).") },
  { value: 5, label: t("Assigned to categories"), description: t("Products in the selected categories, optionally with their subcategories.") },
  { value: 6, label: t("Assigned to brands"), description: t("Products of the selected brands.") },
  { value: 30, label: t("Buy X get Y"), description: t("Buying enough units makes another product, or the same one, free or cheaper (buy 2 get 1).") },
  { value: 10, label: t("Assigned to shipping"), description: t("Taken off the shipping fee once the customer picks a shipping method.") },
]

const typeLabel = (value: number) => DISCOUNT_TYPES.find((x) => x.value === value)?.label ?? String(value)
const BUY_X_GET_Y = 30
const isProductLevel = (type: number) => type === 2 || type === 5 || type === 6

const LIMITATIONS = [
  { value: "0", label: t("Unlimited") },
  { value: "15", label: t("N times only (in total)") },
  { value: "25", label: t("N times per customer") },
]

/* ---------- List ---------- */

type CartRuleRow = {
  id: number
  name: string
  discountType: number
  usePercentage: boolean
  discountPercentage: number
  discountAmount: number
  buyQuantity: number
  getQuantity: number
  couponCode: string | null
  startOn: string | null
  endOn: string | null
  isActive: boolean
  usageCount: number
}

const FILTERS: FilterDef[] = [
  { key: "type", field: "Types", label: t("Discount type"), type: "multi", numeric: true, options: DISCOUNT_TYPES.map((x) => ({ value: String(x.value), label: x.label })) },
  {
    key: "coupon",
    field: "Coupon",
    label: t("Applied"),
    type: "multi",
    options: [
      { value: "coupon", label: t("With a coupon code") },
      { value: "auto", label: t("Automatic") },
    ],
  },
  {
    key: "status",
    field: "Status",
    label: t("Status"),
    type: "multi",
    options: [
      { value: "active", label: t("Enabled") },
      { value: "inactive", label: t("Off") },
    ],
  },
]

export function RuleStatus({ rule, now }: { rule: Pick<CartRuleRow, "isActive" | "startOn" | "endOn">; now: number }) {
  if (!rule.isActive) return <StatusDot tone="grey">{t("Off")}</StatusDot>
  if (rule.endOn && new Date(rule.endOn).getTime() <= now) return <StatusDot tone="red">{t("Expired")}</StatusDot>
  if (rule.startOn && new Date(rule.startOn).getTime() > now) return <StatusDot tone="amber">{t("Not started")}</StatusDot>
  return <StatusDot tone="green">{t("Running")}</StatusDot>
}

export function CartRuleListPage() {
  const queryClient = useQueryClient()
  const money = useMoney()
  const [params, setParams] = useSearchParams()
  const page = Number(params.get("page") ?? 1)
  const q = params.get("q") ?? ""
  const sort = parseSort(params.get("sort"), { predicate: "Id", reverse: true })
  const filters = useUrlFilters(FILTERS)
  const search = { Search: q || undefined, ...filters.search }
  const pageSize = usePageSize()
  const [now] = useState(() => Date.now())

  const query = useQuery({
    queryKey: ["cart-rules", page, pageSize, search, sort],
    queryFn: () => fetchGrid<CartRuleRow>("/api/cart-rules/grid", { page, pageSize, search, sort }),
    placeholderData: keepPreviousData,
  })
  const remove = useMutation({
    mutationFn: (r: CartRuleRow) => api(`/api/cart-rules/${r.id}`, { method: "DELETE" }),
    onSuccess: (_, r) => {
      toast.success(t("Deleted “{0}”", [r.name]))
      queryClient.invalidateQueries({ queryKey: ["cart-rules"] })
      queryClient.invalidateQueries({ queryKey: ["product-discounts"] })
    },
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
        title={t("Discount")}
        description={t("Discounts on the order total, products, categories, brands or shipping; automatic or with a coupon code.")}
        actions={
          <>
            <Button variant="outline" render={<Link to="/cart-rule-usages" />}>
              <HistoryIcon aria-hidden /> {t("Usage history")}
            </Button>
            <Can permission="discounts.manage"><Button render={<Link to="/cart-rules/new" />}>
              <PlusIcon aria-hidden /> {t("Add discount")}
            </Button></Can>
          </>
        }
      />
      <div className="mb-4">
        <FilterBar defs={FILTERS} filters={filters}>
          <SearchInput label={t("Search discounts")} placeholder={t("Name or coupon code…")} value={q} onChange={(value) => update({ q: value, page: 1 })} />
        </FilterBar>
      </div>
      {query.error ? (
        <ErrorState error={query.error} />
      ) : (
        <DataTable
          caption={t("Discount")}
          sort={sort}
          onSortChange={(next) => update({ sort: formatSort(next), page: 1 })}
          rows={query.data?.items}
          isLoading={query.isLoading}
          getRowKey={(r) => r.id}
          rowHref={(r) => `/cart-rules/${r.id}`}
          empty={
            filtered ? (
              <EmptyState title={t("No matching discounts")} description={t("Try removing some filters.")} />
            ) : (
              <EmptyState title={t("No discounts yet")} action={<Can permission="discounts.manage"><Button render={<Link to="/cart-rules/new" />}>{t("Add discount")}</Button></Can>} />
            )
          }
          page={page}
          pageCount={query.data?.numberOfPages}
          total={query.data?.totalRecord}
          onPageChange={(next) => update({ page: next })}
          columns={[
            { key: "name", sortKey: "Name", header: t("Name"), cell: (r) => <span className="font-medium">{r.name}</span> },
            { key: "type", sortKey: "DiscountType", header: t("Type"), cell: (r) => typeLabel(r.discountType) },
            {
              key: "value",
              header: t("Discount value"),
              className: "text-right tabular-nums",
              cell: (r) => (r.discountType === BUY_X_GET_Y ? buyGetLabel(r, money) : r.usePercentage ? `${r.discountPercentage}%` : money(r.discountAmount)),
            },
            {
              key: "coupon",
              header: t("Coupon code"),
              cell: (r) => (r.couponCode ? <span className="font-mono">{r.couponCode}</span> : <span className="text-muted-foreground">{t("Automatic")}</span>),
            },
            {
              key: "period",
              sortKey: "StartOn",
              header: t("Time"),
              className: "text-muted-foreground whitespace-nowrap",
              cell: (r) => (r.startOn || r.endOn ? `${r.startOn ? formatDate(r.startOn) : "…"} – ${r.endOn ? formatDate(r.endOn) : "…"}` : t("Unlimited")),
            },
            { key: "used", header: t("Used"), className: "text-right tabular-nums", cell: (r) => r.usageCount },
            { key: "status", sortKey: "IsActive", header: t("Status"), cell: (r) => <RuleStatus rule={r} now={now} /> },
            {
              key: "actions",
              header: <span className="sr-only">{t("Actions")}</span>,
              className: "w-12 text-right",
              cell: (r) => (
                <ConfirmAction
                  trigger={
                    <Button variant="ghost" size="icon-sm" aria-label={t("Delete {0}", [r.name])} className="text-destructive hover:text-destructive">
                      <Trash2Icon />
                    </Button>
                  }
                  title={t("Delete “{0}”?", [r.name])}
                  description={t("A discount used by orders can't be deleted; turn it off instead.")}
                  confirmLabel={t("Delete")}
                  onConfirm={() => remove.mutateAsync(r)}
                />
              ),
            },
          ]}
        />
      )}
    </>
  )
}

/* ---------- Add / edit ---------- */

type CartRuleForm = {
  id: number
  name: string
  description: string | null
  isActive: boolean
  startOn: string | null
  endOn: string | null
  discountType: number
  usePercentage: boolean
  discountPercentage: number
  discountAmount: number
  maxDiscountAmount: number | null
  maxDiscountedQuantity: number | null
  appliedToSubCategories: boolean
  isCumulative: boolean
  discountLimitation: number
  limitationTimes: number
  minOrderSubTotal: number | null
  isCouponRequired: boolean
  couponCode: string | null
  products: ProductLink[]
  categories: Named[]
  brands: Named[]
  buyQuantity: number
  getQuantity: number
  maxUsesPerOrder: number | null
  getsSameProducts: boolean
  getProducts: ProductLink[]
  getCategories: Named[]
  customerGroupIds: number[]
  usageCount: number
}

const EMPTY_RULE: CartRuleForm = {
  id: 0,
  name: "",
  description: "",
  isActive: true,
  startOn: null,
  endOn: null,
  discountType: 1,
  usePercentage: true,
  discountPercentage: 10,
  discountAmount: 0,
  maxDiscountAmount: null,
  maxDiscountedQuantity: null,
  appliedToSubCategories: true,
  isCumulative: false,
  discountLimitation: 0,
  limitationTimes: 1,
  minOrderSubTotal: null,
  isCouponRequired: false,
  couponCode: "",
  products: [],
  categories: [],
  brands: [],
  buyQuantity: 2,
  getQuantity: 1,
  maxUsesPerOrder: null,
  getsSameProducts: true,
  getProducts: [],
  getCategories: [],
  customerGroupIds: [],
  usageCount: 0,
}


export function CartRuleFormPage() {
  const { id } = useParams()
  const isNew = !id || id === "new"
  const detail = useQuery({ queryKey: ["cart-rules", "detail", id], queryFn: () => api<CartRuleForm>(`/api/cart-rules/${id}`), enabled: !isNew })
  if (isNew) return <CartRuleEditor initial={EMPTY_RULE} isNew />
  if (!detail.data) return <DialogLoading title={t("Edit discount")} error={detail.error} />
  return <CartRuleEditor key={detail.dataUpdatedAt} initial={{ ...EMPTY_RULE, ...detail.data, description: noteHtml(detail.data.description) }} isNew={false} />
}

function CartRuleEditor({ initial, isNew }: { initial: CartRuleForm; isNew: boolean }) {
  const { close } = useRouteDialog()
  const queryClient = useQueryClient()
  const [form, setForm] = useState<CartRuleForm>(initial)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const set = <K extends keyof CartRuleForm>(key: K, value: CartRuleForm[K]) => setForm((f) => ({ ...f, [key]: value }))
  const productLevel = isProductLevel(form.discountType)
  const buyGet = form.discountType === BUY_X_GET_Y
  // A gift is what "buy X get Y" nearly always means; changing back restores the usual start.
  const setType = (type: number) =>
    setForm((f) => ({
      ...f,
      discountType: type,
      ...(isNew && f.usePercentage && type === BUY_X_GET_Y && f.discountPercentage === EMPTY_RULE.discountPercentage ? { discountPercentage: 100 } : {}),
      ...(isNew && f.usePercentage && f.discountType === BUY_X_GET_Y && f.discountPercentage === 100 && type !== BUY_X_GET_Y ? { discountPercentage: EMPTY_RULE.discountPercentage } : {}),
    }))

  const categories = useQuery({ queryKey: ["categories"], queryFn: () => api<(Category & { isPublished: boolean })[]>("/api/categories"), enabled: form.discountType === 5 || buyGet })
  const brands = useQuery({ queryKey: ["brands"], queryFn: () => api<TargetOption[]>("/api/brands"), enabled: form.discountType === 6 })
  const groups = useQuery({ queryKey: ["customer-groups", "all"], queryFn: () => api<Named[]>("/api/customergroups") })
  const categoryOptions: TargetOption[] = flattenTree(categories.data ?? []).map(({ category, depth }) => ({
    id: category.id,
    name: category.name,
    isPublished: (category as Category & { isPublished: boolean }).isPublished,
    depth,
  }))

  const save = useMutation({
    mutationFn: () => (isNew ? api("/api/cart-rules", { method: "POST", json: form }) : api(`/api/cart-rules/${form.id}`, { method: "PUT", json: form })),
    onSuccess: () => {
      toast.success(isNew ? t("Added “{0}”", [form.name]) : t("Saved “{0}”", [form.name]))
      queryClient.invalidateQueries({ queryKey: ["cart-rules"] })
      queryClient.invalidateQueries({ queryKey: ["product-discounts"] })
      close()
    },
  })

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const next: Record<string, string> = {}
    if (!form.name.trim()) next.name = t("Enter the discount name.")
    if (form.usePercentage && !(form.discountPercentage > 0 && form.discountPercentage <= 100)) next.discountPercentage = t("The percentage must be more than 0 and at most 100.")
    if (!form.usePercentage && !(form.discountAmount > 0)) next.discountAmount = t("The discount amount must be more than 0.")
    if (form.isCouponRequired && !form.couponCode?.trim()) next.couponCode = t("Enter the coupon code.")
    if (form.discountLimitation !== 0 && !(form.limitationTimes > 0)) next.limitationTimes = t("Enter how many times it can be used (more than 0).")
    if (form.discountType === 2 && !form.products.length) next.targets = t("Pick at least one discounted product.")
    if (form.discountType === 5 && !form.categories.length) next.targets = t("Pick at least one discounted category.")
    if (form.discountType === 6 && !form.brands.length) next.targets = t("Pick at least one discounted brand.")
    if (buyGet) {
      if (!(form.buyQuantity > 0)) next.buyQuantity = t("Enter a quantity above 0.")
      if (!(form.getQuantity > 0)) next.getQuantity = t("Enter a quantity above 0.")
      if (!form.products.length && !form.categories.length) next.targets = t("Choose the products or categories to buy.")
      if (!form.getsSameProducts && !form.getProducts.length && !form.getCategories.length) next.getTargets = t("Choose the products or categories given.")
    }
    if (form.startOn && form.endOn && form.endOn <= form.startOn) next.endOn = t("The end date must be after the start date.")
    setErrors(next)
    if (!Object.keys(next).length) save.mutate()
  }

  return (
    <DialogForm title={isNew ? t("Add discount") : form.name} onSubmit={submit} submitting={save.isPending} submitLabel={isNew ? t("Add") : t("Save changes")}>
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <div className="grid content-start gap-6">
          <Section title={t("Information")}>
            <Field label={t("Discount name")} htmlFor="cr-name" required error={errors.name} hint={t("Customers see this name in the cart and the order.")}>
              <Input id="cr-name" value={form.name} onChange={(e) => set("name", e.target.value)} />
            </Field>
            <Field label={t("Staff notes")} htmlFor="cr-desc">
              <RichTextEditor id="cr-desc" mediaSource="discounts" minHeight="6rem" value={form.description ?? ""} onChange={(v) => set("description", v)} />
            </Field>
            <SwitchField id="cr-active" label={t("Enabled")} checked={form.isActive} onCheckedChange={(v) => set("isActive", v)} />
            <Field label={t("Start")} htmlFor="cr-start" hint={t("Leave empty to start now.")}>
              <DateTimePicker id="cr-start" value={form.startOn} onChange={(v) => set("startOn", v)} />
            </Field>
            <Field label={t("End")} htmlFor="cr-end" error={errors.endOn} hint={t("Leave empty if it never expires.")}>
              <DateTimePicker id="cr-end" value={form.endOn} defaultTime="23:59" invalid={!!errors.endOn} onChange={(v) => set("endOn", v)} />
            </Field>
          </Section>

          <Section title={t("Discount type")} description={t("Different types add up; within one type the customer gets the best deal.")}>
            <RadioGroup aria-label={t("Discount type")} value={String(form.discountType)} onValueChange={(value) => setType(Number(value))}>
              {DISCOUNT_TYPES.map((type) => (
                <FieldLabel key={type.value} htmlFor={`cr-type-${type.value}`}>
                  <UiField orientation="horizontal">
                    <RadioGroupItem value={String(type.value)} id={`cr-type-${type.value}`} />
                    <FieldContent>
                      <FieldTitle>{type.label}</FieldTitle>
                      <FieldDescription>{type.description}</FieldDescription>
                    </FieldContent>
                  </UiField>
                </FieldLabel>
              ))}
            </RadioGroup>
          </Section>
        </div>

        <div className="grid content-start gap-6">
          <Section title={t("Discount value")}>
            <SwitchField
              id="cr-percent"
              label={t("Use percentage")}
              description={buyGet ? t("100% = free. Turn off to take an amount off each unit.") : productLevel ? t("Computed on each product's selling price.") : t("Turn off for a fixed amount.")}
              checked={form.usePercentage}
              onCheckedChange={(v) => set("usePercentage", v)}
            />
            {form.usePercentage ? (
              <>
                <Field label={t("Discount percentage")} htmlFor="cr-pct" required error={errors.discountPercentage}>
                  <InputGroup>
                    <NumberInput inGroup id="cr-pct" min={0} max={100} value={form.discountPercentage} onValueChange={(v) => set("discountPercentage", v ?? 0)} />
                    <InputGroupAddon align="inline-end">%</InputGroupAddon>
                  </InputGroup>
                </Field>
                <Field
                  label={t("Maximum discount")}
                  htmlFor="cr-max"
                  hint={buyGet ? t("The most this takes off one order. Leave empty for no limit.") : productLevel ? t("Maximum discount for each product in the cart. Leave empty for no limit.") : t("Leave empty for no limit.")}
                >
                  <NumberInput money id="cr-max" value={form.maxDiscountAmount} onValueChange={(v) => set("maxDiscountAmount", v)} />
                </Field>
              </>
            ) : (
              <Field
                label={t("Discount amount")}
                htmlFor="cr-amount"
                required
                error={errors.discountAmount}
                hint={productLevel || buyGet ? t("Taken off each unit (never more than its price).") : undefined}
              >
                <NumberInput money id="cr-amount" value={form.discountAmount} onValueChange={(v) => set("discountAmount", v ?? 0)} />
              </Field>
            )}
            {productLevel ? (
              <Field label={t("Maximum discounted quantity")} htmlFor="cr-maxqty" hint={t("Units of each product that get the discount, e.g. 1 = only one item. Leave empty to discount them all.")}>
                <NumberInput id="cr-maxqty" decimals={0} min={1} value={form.maxDiscountedQuantity} onValueChange={(v) => set("maxDiscountedQuantity", v)} />
              </Field>
            ) : null}
            {buyGet ? (
              <Field label={t("Uses per order")} htmlFor="cr-uses" hint={t("For example 1 = one gift per order. Leave empty to give as often as the quantity bought allows.")}>
                <NumberInput id="cr-uses" decimals={0} min={1} value={form.maxUsesPerOrder} onValueChange={(v) => set("maxUsesPerOrder", v)} />
              </Field>
            ) : (
              <SwitchField
                id="cr-cumulative"
                label={t("Cumulative")}
                description={t("Adds up with other cumulative discounts of the same type. When off, the customer only gets the highest discount of this type.")}
                checked={form.isCumulative}
                onCheckedChange={(v) => set("isCumulative", v)}
              />
            )}
          </Section>

          <Section title={t("Coupon code")}>
            <SwitchField
              id="cr-coupon"
              label={t("Require a code")}
              description={t("Turn off to discount every eligible cart automatically.")}
              checked={form.isCouponRequired}
              onCheckedChange={(v) => set("isCouponRequired", v)}
            />
            {form.isCouponRequired ? (
              <Field label={t("Code")} htmlFor="cr-code" required error={errors.couponCode}>
                <Input id="cr-code" className="font-mono uppercase" value={form.couponCode ?? ""} onChange={(e) => set("couponCode", e.target.value.toUpperCase())} />
              </Field>
            ) : null}
          </Section>

          <Section title={t("Requirements and limits")}>
            <Field label={t("Discount limitation")} htmlFor="cr-limit" hint={isNew ? undefined : t("Used by {0} order(s).", [form.usageCount])}>
              <SelectInput
                id="cr-limit"
                className="w-full"
                value={String(form.discountLimitation)}
                onValueChange={(value) => set("discountLimitation", Number(value || 0))}
                options={LIMITATIONS}
              />
            </Field>
            {form.discountLimitation !== 0 ? (
              <Field label={t("Times (N)")} htmlFor="cr-times" required error={errors.limitationTimes}>
                <NumberInput id="cr-times" decimals={0} min={1} value={form.limitationTimes} onValueChange={(v) => set("limitationTimes", v ?? 0)} />
              </Field>
            ) : null}
            <Field label={t("Minimum order")} htmlFor="cr-min" hint={t("Goods total (at selling prices) the cart must reach. Leave empty for none.")}>
              <NumberInput money id="cr-min" value={form.minOrderSubTotal} onValueChange={(v) => set("minOrderSubTotal", v)} />
            </Field>
            <Field label={t("Customer groups")} hint={t("Only customers in these groups get the discount. Leave empty for every customer.")}>
              <NamedPicker
                label={t("Pick customer groups")}
                options={groups.data ?? []}
                value={(groups.data ?? []).filter((g) => form.customerGroupIds.includes(g.id))}
                onChange={(v) => set("customerGroupIds", v.map((g) => g.id))}
                placeholder={t("Every customer")}
              />
            </Field>
          </Section>
        </div>

        {buyGet ? (
          <div className="xl:col-span-2">
            <BuyGetPanels rule={form} categoryOptions={categoryOptions} errors={errors} onChange={(next) => setForm((f) => ({ ...f, ...next }))} />
          </div>
        ) : null}
        {form.discountType === 2 ? (
          <div className="grid gap-2 xl:col-span-2">
            <DiscountProductsPanel items={form.products} rule={form} onChange={(next) => set("products", next)} />
            {errors.targets ? <FieldError>{errors.targets}</FieldError> : null}
          </div>
        ) : null}
        {form.discountType === 5 ? (
          <div className="grid gap-2 xl:col-span-2">
            <TargetsPanel
              title={t("Discounted categories")}
              description={t("Products in these categories (variants follow their parent product's categories).")}
              column={t("Category")}
              pickLabel={t("Pick categories")}
              emptyText={t("No categories yet. Click “Pick categories” to add some.")}
              options={categoryOptions}
              items={form.categories}
              onChange={(next) => set("categories", next)}
            >
              <SwitchField
                id="cr-subcats"
                label={t("Apply to subcategories")}
                description={t("Products in subcategories of the selected categories are discounted too.")}
                checked={form.appliedToSubCategories}
                onCheckedChange={(v) => set("appliedToSubCategories", v)}
              />
            </TargetsPanel>
            {errors.targets ? <FieldError>{errors.targets}</FieldError> : null}
          </div>
        ) : null}
        {form.discountType === 6 ? (
          <div className="grid gap-2 xl:col-span-2">
            <TargetsPanel
              title={t("Discounted brands")}
              description={t("Products of these brands (variants follow their parent product's brand).")}
              column={t("Brands")}
              pickLabel={t("Pick brands")}
              emptyText={t("No brands yet. Click “Pick brands” to add some.")}
              options={brands.data ?? []}
              items={form.brands}
              onChange={(next) => set("brands", next)}
            />
            {errors.targets ? <FieldError>{errors.targets}</FieldError> : null}
          </div>
        ) : null}
      </div>
    </DialogForm>
  )
}

/** Multi-pick over a loaded list (Combobox chips, filtered in the browser). */
export function NamedPicker({ label, options, value, onChange, placeholder }: { label: string; options: Named[]; value: Named[]; onChange: (next: Named[]) => void; placeholder?: string }) {
  const anchor = useComboboxAnchor()
  return (
    <Combobox
      multiple
      autoHighlight
      items={options}
      value={value}
      // Base UI clears a multiple combobox on Escape; here Escape only closes the popup.
      onValueChange={(next: Named[], details) => {
        if (details.reason !== "escape-key") onChange(next)
      }}
      itemToStringLabel={(x: Named) => x.name}
      isItemEqualToValue={(a: Named, b: Named) => a.id === b.id}
    >
      <ComboboxChips ref={anchor} className="w-full">
        <ComboboxValue>
          {(selected: Named[]) => (
            <Fragment>
              {selected.map((x) => (
                <ComboboxChip key={x.id}>{x.name}</ComboboxChip>
              ))}
              <ComboboxChipsInput aria-label={label} placeholder={selected.length ? "" : placeholder} />
            </Fragment>
          )}
        </ComboboxValue>
      </ComboboxChips>
      <ComboboxContent anchor={anchor}>
        <ComboboxEmpty>{t("Nothing found.")}</ComboboxEmpty>
        <ComboboxList>
          {(x: Named) => (
            <ComboboxItem key={x.id} value={x}>
              {x.name}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}
