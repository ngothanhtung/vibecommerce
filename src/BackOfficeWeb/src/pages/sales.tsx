import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowLeftIcon, ListPlusIcon, MinusIcon, PlusIcon, SaveIcon, Trash2Icon, UserRoundIcon } from "lucide-react"
import { useEffect, useMemo, useState, type ReactNode } from "react"
import { Link, useNavigate, useParams, useSearchParams } from "react-router"
import { toast } from "sonner"
import { api, ApiError, fetchGrid } from "@/lib/api"
import { formatDateTime, useMoney } from "@/lib/format"
import { ConfirmAction } from "@/components/confirm"
import { DataTable, useUrlSort } from "@/components/data-table"
import { EmptyState, ErrorState, Field, PageHeader, Section, SelectInput } from "@/components/common"
import { CustomerPickerDialog, type PickedCustomer } from "@/pages/customer-picker"
import { ProductPickerDialog, ProductThumb } from "@/pages/products/linked-products"
import type { ProductLink } from "@/pages/products/parts"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Field as UiField, FieldContent, FieldDescription, FieldLabel, FieldTitle } from "@/components/ui/field"
import { Item, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { DialogForm, DialogLoading, DialogView, useRouteDialog } from "@/components/form-dialog"
import { usePageSize } from "@/lib/ui-store"
import { t } from "@/lib/i18n"

type Named = { id: number; name: string }

/* =====================================================================
 * Create order on behalf of a customer
 * ===================================================================== */

/** `stopped`: a product of a draft that is no longer on sale. */
type Line = { productId: number; product: ProductLink; quantity: number; stopped?: boolean }
type CheckoutItem = { id: number; productId: number; productName: string; productPrice: number; quantity: number }
type Checkout = {
  id: string
  subTotal: number
  discount: number
  taxAmount: number | null
  shippingAmount: number | null
  isProductPriceIncludeTax: boolean
  couponValidationErrorMessage: string | null
  items: CheckoutItem[]
}
type ShippingPrice = { name: string; price: number; description: string | null }
type SavedAddress = { userAddressId: number; contactName: string; phone: string | null; addressLine1: string; districtName: string | null; stateOrProvinceName: string | null; countryName: string }
type NewAddress = { contactName: string; phone: string; addressLine1: string; countryId: string; stateOrProvinceId: number | null; districtId: number | null; city: string; zipCode: string }

const EMPTY_ADDRESS: NewAddress = { contactName: "", phone: "", addressLine1: "", countryId: "VN", stateOrProvinceId: null, districtId: null, city: "", zipCode: "" }

/** What "Save draft" keeps; every part may be missing. */
type DraftForm = {
  customerId: number | null
  items: { productId: number; quantity: number }[]
  couponCode: string | null
  addressId: number | null
  address: { [K in keyof NewAddress]: NewAddress[K] | null } | null
  shippingMethod: string | null
  orderNote: string | null
}
type Draft = {
  id: number
  form: DraftForm
  customer: PickedCustomer | null
  products: { id: number; name: string; sku: string | null; price: number; thumbnailImageUrl: string | null; canOrder: boolean }[]
  completedOn: string | null
  orderId: number | null
}

const newAddressFor = (customer: PickedCustomer): NewAddress => ({ ...EMPTY_ADDRESS, contactName: customer.fullName, phone: customer.phoneNumber ?? "" })

/** /orders/new; ?customer=ID starts with that customer (from the customer detail). */
export function OrderCreatePage() {
  const customerId = useSearchParams()[0].get("customer")
  const customer = useQuery({
    queryKey: ["user", customerId],
    queryFn: () => api<{ id: number; fullName: string; email: string | null; phoneNumber: string | null }>(`/api/customers/${customerId}`),
    enabled: !!customerId,
  })
  if (customerId && !customer.data) return <DialogLoading title={t("Create order")} error={customer.error} />
  return <OrderCreateForm customer={customer.data} />
}

/** /draft-orders/:id: the same form filled with what was saved. */
export function DraftOrderPage() {
  const { id } = useParams()
  const { close } = useRouteDialog()
  const queryClient = useQueryClient()
  const draft = useQuery({ queryKey: ["draft-order", id], queryFn: () => api<Draft>(`/api/draft-orders/${id}`), gcTime: 0, staleTime: Infinity })
  const remove = useMutation({
    mutationFn: () => api(`/api/draft-orders/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success(t("Draft #{0} deleted", [id]))
      queryClient.invalidateQueries({ queryKey: ["draft-orders"] })
      close()
    },
  })
  const title = t("Draft order #{0}", [id])
  if (!draft.data) return <DialogLoading title={title} error={draft.error} />
  if (draft.data.completedOn)
    return (
      <DialogView title={title} actions={draft.data.orderId ? <Button render={<Link to={`/orders/${draft.data.orderId}`} replace />}>{t("Open order #{0}", [draft.data.orderId])}</Button> : undefined}>
        <EmptyState title={t("This draft has become an order.")} description={formatDateTime(draft.data.completedOn)} />
      </DialogView>
    )
  return (
    <OrderCreateForm
      draft={draft.data}
      extra={
        <ConfirmAction
          trigger={
            <Button type="button" variant="ghost" className="text-destructive hover:text-destructive">
              <Trash2Icon aria-hidden /> {t("Delete draft")}
            </Button>
          }
          title={t("Delete draft #{0}?", [id])}
          description={t("Everything entered in this draft will be lost.")}
          confirmLabel={t("Delete draft")}
          onConfirm={() => remove.mutateAsync()}
        />
      }
    />
  )
}

function OrderCreateForm({ draft, customer: startCustomer, extra }: { draft?: Draft; customer?: PickedCustomer; extra?: ReactNode }) {
  const money = useMoney()
  const navigate = useNavigate()
  const { close } = useRouteDialog()
  const queryClient = useQueryClient()
  const [customer, setCustomer] = useState<PickedCustomer | null>(draft?.customer ?? startCustomer ?? null)
  const [pickingCustomer, setPickingCustomer] = useState(false)
  const [lines, setLines] = useState<Line[]>(() =>
    (draft?.products ?? []).map((p) => ({
      productId: p.id,
      product: { id: p.id, name: p.name, sku: p.sku, price: p.price, thumbnailImageUrl: p.thumbnailImageUrl, isPublished: p.canOrder },
      quantity: draft!.form.items.find((i) => i.productId === p.id)?.quantity ?? 1,
      stopped: !p.canOrder,
    }))
  )
  const [picking, setPicking] = useState(false)
  const [coupon, setCoupon] = useState(draft?.form.couponCode ?? "")
  const [checkout, setCheckout] = useState<Checkout | null>(null)
  const [addressId, setAddressId] = useState<string>(String(draft?.form.addressId ?? 0))
  const [address, setAddress] = useState<NewAddress>(() => {
    const saved = draft?.form.address
    if (!saved) return customer ? newAddressFor(customer) : EMPTY_ADDRESS
    return { ...EMPTY_ADDRESS, ...(Object.fromEntries(Object.entries(saved).filter(([, value]) => value !== null)) as Partial<NewAddress>) }
  })
  const [shippingOptions, setShippingOptions] = useState<ShippingPrice[]>([])
  const [shippingMethod, setShippingMethod] = useState(draft?.form.shippingMethod ?? "")
  const [note, setNote] = useState(draft?.form.orderNote ?? "")

  const addresses = useQuery({
    queryKey: ["user-addresses", customer?.id],
    queryFn: () => api<{ addresses: SavedAddress[]; defaultShippingAddressId: number }>(`/api/users/${customer!.id}/addresses`),
    enabled: !!customer,
  })
  // A draft keeps the address picked in it, as long as the customer still has it.
  const draftAddress = draft && customer?.id === draft.form.customerId ? (draft.form.addressId ?? 0) : null
  useEffect(() => {
    if (!addresses.data) return
    const saved = addresses.data.addresses
    if (draftAddress !== null && (draftAddress === 0 || saved.some((a) => a.userAddressId === draftAddress))) setAddressId(String(draftAddress))
    else setAddressId(String(addresses.data.defaultShippingAddressId || saved[0]?.userAddressId || 0))
  }, [addresses.data, draftAddress])

  const countries = useQuery({ queryKey: ["countries-shipping"], queryFn: () => api<{ id: string; name: string }[]>("/api/countries?shippingEnabled=true") })
  const states = useQuery({
    queryKey: ["states", address.countryId],
    queryFn: () => api<Named[]>(`/api/countries/${address.countryId}/states-provinces`),
    enabled: !!address.countryId,
  })
  const districts = useQuery({
    queryKey: ["districts", address.stateOrProvinceId],
    queryFn: () => api<Named[]>(`/api/states-provinces/${address.stateOrProvinceId}/districts`),
    enabled: !!address.stateOrProvinceId,
  })

  // Any change to the basket invalidates the checkout; it is rebuilt on "Tính phí".
  useEffect(() => {
    setCheckout(null)
    setShippingOptions([])
  }, [lines, coupon, customer])

  const usingNewAddress = addressId === "0"
  const addressReady = usingNewAddress ? !!(address.contactName && address.addressLine1 && address.stateOrProvinceId) : true

  const quote = useMutation({
    mutationFn: async () => {
      const created = await api<Checkout>("/api/checkout/for-customer", {
        method: "POST",
        json: { customerId: customer!.id, couponCode: coupon || null, items: lines.map((l) => ({ productId: l.productId, quantity: l.quantity })) },
      })
      const priced = await api<{ shippingPrices: ShippingPrice[]; selectedShippingMethodName: string; checkoutVm: Checkout }>(
        `/api/checkout/${created.id}/update-tax-and-shipping-prices`,
        {
          method: "POST",
          json: {
            existingShippingAddressId: Number(addressId),
            newShippingAddress: usingNewAddress ? { ...address, countryId: address.countryId, stateOrProvinceId: address.stateOrProvinceId ?? 0 } : null,
            selectedShippingMethodName: shippingMethod || null,
          },
        }
      )
      return { created, priced }
    },
    onSuccess: ({ priced }) => {
      setCheckout(priced.checkoutVm)
      setShippingOptions(priced.shippingPrices)
      setShippingMethod(priced.selectedShippingMethodName ?? priced.shippingPrices[0]?.name ?? "")
      if (!priced.shippingPrices.length) toast.error(t("No shipping method for this address."))
      if (priced.checkoutVm.couponValidationErrorMessage) toast.error(priced.checkoutVm.couponValidationErrorMessage)
    },
  })

  const place = useMutation({
    mutationFn: () =>
      api<{ id: number }>(`/api/checkout/${checkout!.id}/order${draft ? `?draftId=${draft.id}` : ""}`, {
        method: "POST",
        json: {
          shippingMethod,
          shippingAddressId: Number(addressId),
          newAddressForm: usingNewAddress ? { ...address, stateOrProvinceId: address.stateOrProvinceId ?? 0 } : null,
          useShippingAddressAsBillingAddress: true,
          orderNote: note || null,
        },
      }),
    onSuccess: (result) => {
      toast.success(t("Created order #{0}", [result.id]))
      queryClient.invalidateQueries({ queryKey: ["orders"] })
      queryClient.invalidateQueries({ queryKey: ["draft-orders"] })
      // Open the new order instead of returning to the list.
      navigate(`/orders/${result.id}`, { replace: true })
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 400) toast.error(error.message)
    },
    meta: { silent: true },
  })

  const saveDraft = useMutation({
    mutationFn: () => {
      const form: DraftForm = {
        customerId: customer?.id ?? null,
        items: lines.map((l) => ({ productId: l.productId, quantity: l.quantity })),
        couponCode: coupon.trim() || null,
        addressId: Number(addressId) || null,
        address: usingNewAddress ? address : null,
        shippingMethod: shippingMethod || null,
        orderNote: note.trim() || null,
      }
      return draft ? api(`/api/draft-orders/${draft.id}`, { method: "PUT", json: form }) : api("/api/draft-orders", { method: "POST", json: form })
    },
    onSuccess: () => {
      toast.success(t("Draft order saved"))
      queryClient.invalidateQueries({ queryKey: ["draft-orders"] })
      // A new draft is found again in the list of drafts.
      if (draft) close()
      else navigate("/draft-orders", { replace: true })
    },
  })

  const productLinks: ProductLink[] = useMemo(() => lines.map((l) => l.product), [lines])
  const setAddr = (patch: Partial<NewAddress>) => setAddress((a) => ({ ...a, ...patch }))

  return (
    <DialogForm
      title={draft ? t("Draft order #{0}", [draft.id]) : t("Create order")}
      extra={
        <>
          <Button type="button" variant="outline" disabled={saveDraft.isPending || place.isPending || (!customer && !lines.length)} onClick={() => saveDraft.mutate()}>
            <SaveIcon aria-hidden /> {saveDraft.isPending ? t("Saving…") : t("Save draft")}
          </Button>
          {extra}
        </>
      }
      description={t("Place an order on behalf of a customer, e.g. a phone order. The order is created with cash on delivery.")}
      onSubmit={(e) => {
        e.preventDefault()
        if (checkout && shippingMethod) place.mutate()
      }}
      submitting={place.isPending}
      submitLabel={t("Create order")}
      submitDisabled={!checkout || !shippingMethod}
    >
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="grid min-w-0 content-start gap-6">
          <Section
            title={t("1. Customer")}
            actions={
              <Button type="button" variant="outline" size="sm" onClick={() => setPickingCustomer(true)}>
                <UserRoundIcon aria-hidden /> {customer ? t("Change customer") : t("Choose customer")}
              </Button>
            }
          >
            <CustomerPickerDialog
              open={pickingCustomer}
              onOpenChange={setPickingCustomer}
              onPick={(picked) => {
                setPickingCustomer(false)
                if (picked.id === customer?.id) return
                setCustomer(picked)
                // The customer usually receives the order; the address itself never carries over to someone else.
                setAddressId("0")
                setAddress(newAddressFor(picked))
              }}
            />
            {customer ? (
              <Item variant="outline">
                <ItemMedia variant="icon">
                  <UserRoundIcon />
                </ItemMedia>
                <ItemContent>
                  <ItemTitle>{customer.fullName}</ItemTitle>
                  <ItemDescription>{[customer.phoneNumber, customer.email].filter(Boolean).join(" · ")}</ItemDescription>
                </ItemContent>
              </Item>
            ) : (
              <p className="text-sm text-muted-foreground">{t("No customer yet. Click “Choose customer” to find one or create a new one.")}</p>
            )}
          </Section>

          <Section
            title={t("2. Products")}
            actions={
              <Button type="button" variant="outline" size="sm" onClick={() => setPicking(true)}>
                <ListPlusIcon aria-hidden /> {t("Choose products")}
              </Button>
            }
          >
            <ProductPickerDialog
              open={picking}
              onOpenChange={setPicking}
              title={t("Choose products")}
              description={t("Products on sale. A product with options is listed once per variant.")}
              orderable
              value={productLinks}
              onConfirm={(next) => {
                // Lines already in the order keep their quantity.
                setLines(next.map((p) => lines.find((l) => l.productId === p.id) ?? { productId: p.id, product: p, quantity: 1 }))
                setPicking(false)
              }}
            />
            {lines.length ? (
              <ul className="divide-y rounded-lg border">
                {lines.map((l) => (
                  <li key={l.productId} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
                    <ProductThumb url={l.product.thumbnailImageUrl} />
                    <span className="min-w-0 flex-1 basis-40">
                      <span className="block font-medium">{l.product.name}</span>
                      <span className="block text-muted-foreground tabular-nums">
                        {[l.product.sku, l.product.price !== undefined ? money(l.product.price) : null].filter(Boolean).join(" · ")}
                      </span>
                      {l.stopped ? <span className="block text-destructive">{t("No longer on sale: remove it from the order")}</span> : null}
                    </span>
                    <span className="flex items-center gap-1">
                      <Button type="button" variant="outline" size="icon-xs" aria-label={t("Decrease {0}", [l.product.name])} disabled={l.quantity <= 1} onClick={() => setLines(lines.map((x) => (x.productId === l.productId ? { ...x, quantity: x.quantity - 1 } : x)))}>
                        <MinusIcon />
                      </Button>
                      <span className="w-8 text-center tabular-nums">{l.quantity}</span>
                      <Button type="button" variant="outline" size="icon-xs" aria-label={t("Add {0}", [l.product.name])} onClick={() => setLines(lines.map((x) => (x.productId === l.productId ? { ...x, quantity: x.quantity + 1 } : x)))}>
                        <PlusIcon />
                      </Button>
                      <Button type="button" variant="ghost" size="icon-xs" className="ml-2" aria-label={t("Remove {0}", [l.product.name])} onClick={() => setLines(lines.filter((x) => x.productId !== l.productId))}>
                        <Trash2Icon />
                      </Button>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">{t("No products yet. Click “Choose products” to search and add.")}</p>
            )}
            <Field label={t("Coupon code")} htmlFor="coupon">
              <Input id="coupon" className="max-w-xs" value={coupon} onChange={(e) => setCoupon(e.target.value)} placeholder={t("Optional")} />
            </Field>
          </Section>

          <Section title={t("3. Shipping address")}>
            {!customer ? (
              <p className="text-sm text-muted-foreground">{t("Choose a customer first.")}</p>
            ) : (
              <>
                {addresses.data?.addresses.length ? (
                  <RadioGroup aria-label={t("Choose address")} value={addressId} onValueChange={(value) => setAddressId(String(value))}>
                    {addresses.data.addresses.map((a) => (
                      <FieldLabel key={a.userAddressId} htmlFor={`addr-${a.userAddressId}`}>
                        <UiField orientation="horizontal">
                          <RadioGroupItem value={String(a.userAddressId)} id={`addr-${a.userAddressId}`} />
                          <FieldContent>
                            <FieldTitle>
                              {a.contactName}
                              {a.phone ? `, ${a.phone}` : ""}
                            </FieldTitle>
                            <FieldDescription>{[a.addressLine1, a.districtName, a.stateOrProvinceName, a.countryName].filter(Boolean).join(", ")}</FieldDescription>
                          </FieldContent>
                        </UiField>
                      </FieldLabel>
                    ))}
                    <FieldLabel htmlFor="addr-new">
                      <UiField orientation="horizontal">
                        <RadioGroupItem value="0" id="addr-new" />
                        <FieldContent>
                          <FieldTitle>{t("Ship to a different address")}</FieldTitle>
                        </FieldContent>
                      </UiField>
                    </FieldLabel>
                  </RadioGroup>
                ) : null}
                {usingNewAddress ? (
                  <div className="grid gap-4">
                    <Field label={t("Recipient")} htmlFor="a-name" required>
                      <Input id="a-name" value={address.contactName} onChange={(e) => setAddr({ contactName: e.target.value })} />
                    </Field>
                    <Field label={t("Phone")} htmlFor="a-phone">
                      <Input id="a-phone" type="tel" value={address.phone} onChange={(e) => setAddr({ phone: e.target.value })} />
                    </Field>
                    <Field label={t("Address")} htmlFor="a-line" required>
                      <Input id="a-line" value={address.addressLine1} onChange={(e) => setAddr({ addressLine1: e.target.value })} />
                    </Field>
                    <Field label={t("Country")} htmlFor="a-country">
                      <SelectInput
                        id="a-country"
                        className="w-full"
                        value={address.countryId}
                        onValueChange={(value) => setAddr({ countryId: value, stateOrProvinceId: null, districtId: null })}
                        options={(countries.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
                      />
                    </Field>
                    <Field label={t("State / province")} htmlFor="a-state" required>
                      <SelectInput
                        id="a-state"
                        className="w-full"
                        value={address.stateOrProvinceId}
                        onValueChange={(value) => setAddr({ stateOrProvinceId: value ? Number(value) : null, districtId: null })}
                        placeholder={t("— Choose —")}
                        options={(states.data ?? []).map((s) => ({ value: s.id, label: s.name }))}
                      />
                    </Field>
                    <Field label={t("Ward / commune")} htmlFor="a-district">
                      <SelectInput
                        id="a-district"
                        className="w-full"
                        value={address.districtId}
                        onValueChange={(value) => setAddr({ districtId: value ? Number(value) : null })}
                        clearLabel={t("— Choose —")}
                        options={(districts.data ?? []).map((d) => ({ value: d.id, label: d.name }))}
                      />
                    </Field>
                  </div>
                ) : null}
              </>
            )}
          </Section>
        </div>

        <div className="grid content-start gap-6">
          <Section title={t("4. Subtotal and shipping")}>
            <Button variant="outline" disabled={!customer || !lines.length || lines.some((l) => l.stopped) || !addressReady || quote.isPending} onClick={() => quote.mutate()}>
              {quote.isPending ? t("Calculating…") : checkout ? t("Recalculate") : t("Calculate totals and shipping")}
            </Button>
            {checkout ? (
              <>
                <ul className="divide-y text-sm">
                  {checkout.items.map((i) => (
                    <li key={i.id} className="flex justify-between gap-2 py-1.5">
                      <span>
                        {i.productName} × {i.quantity}
                      </span>
                      <span className="tabular-nums">{money(i.productPrice * i.quantity)}</span>
                    </li>
                  ))}
                </ul>
                {shippingOptions.length ? (
                  <Field label={t("Shipping methods")} htmlFor="ship">
                    <SelectInput
                      id="ship"
                      className="w-full"
                      value={shippingMethod}
                      onValueChange={setShippingMethod}
                      options={shippingOptions.map((o) => ({ value: o.name, label: `${o.name} (${money(o.price)})` }))}
                    />
                  </Field>
                ) : null}
                <dl className="grid gap-1 border-t pt-3 text-sm">
                  <div className="flex justify-between"><dt className="text-muted-foreground">{t("Subtotal")}</dt><dd className="tabular-nums">{money(checkout.subTotal)}</dd></div>
                  {checkout.discount ? <div className="flex justify-between"><dt className="text-muted-foreground">{t("Discount")}</dt><dd className="tabular-nums">−{money(checkout.discount)}</dd></div> : null}
                  <div className="flex justify-between"><dt className="text-muted-foreground">{t("Shipping")}</dt><dd className="tabular-nums">{money(shippingOptions.find((o) => o.name === shippingMethod)?.price ?? checkout.shippingAmount ?? 0)}</dd></div>
                  {checkout.taxAmount ? (
                    <div className="flex justify-between">
                      <dt className="text-muted-foreground">{t("Tax")}{checkout.isProductPriceIncludeTax ? t(" (included in price)") : ""}</dt>
                      <dd className="tabular-nums">{money(checkout.taxAmount)}</dd>
                    </div>
                  ) : null}
                  <div className="mt-1 flex justify-between border-t pt-2 font-medium">
                    <dt>{t("Total")}</dt>
                    <dd className="tabular-nums">
                      {money(
                        checkout.subTotal -
                          checkout.discount +
                          (shippingOptions.find((o) => o.name === shippingMethod)?.price ?? checkout.shippingAmount ?? 0) +
                          (checkout.isProductPriceIncludeTax ? 0 : checkout.taxAmount ?? 0)
                      )}
                    </dd>
                  </div>
                </dl>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">{t("Choose the customer, products and address, then calculate to see the shipping fee.")}</p>
            )}
            <Field label={t("Order note")} htmlFor="note">
              <Textarea id="note" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
          </Section>
        </div>
      </div>
    </DialogForm>
  )
}

/* =====================================================================
 * Discount usage history (the discounts themselves: pages/discounts.tsx)
 * ===================================================================== */

type UsageRow = { id: number; cartRuleId: number; cartRuleName: string; userId: number; fullName: string; couponCode: string | null; orderId: number; createdOn: string }

export function CartRuleUsagePage() {
  const [page, setPage] = useState(1)
  const [term, setTerm] = useState("")
  const [search, setSearch] = useState("")
  const [sort, setSort] = useUrlSort({ predicate: "CreatedOn", reverse: true }, () => setPage(1))
  const pageSize = usePageSize()
  const query = useQuery({
    queryKey: ["cart-rule-usages", page, pageSize, sort, search],
    queryFn: () => fetchGrid<UsageRow>("/api/cart-rule-usages/grid", { page, pageSize, search: { CouponCode: search }, sort }),
    placeholderData: keepPreviousData,
  })
  return (
    <>
      <PageHeader
        title={t("Discount usage history")}
        description={t("Each discount applied to an order (automatically or with a coupon).")}
        actions={
          <Button variant="outline" render={<Link to="/cart-rules" />}>
            <ArrowLeftIcon aria-hidden /> {t("Discount")}
          </Button>
        }
      />
      <form
        className="mb-4 flex flex-wrap items-center gap-2"
        role="search"
        onSubmit={(e) => {
          e.preventDefault()
          setPage(1)
          setSearch(term.trim())
        }}
      >
        <Input aria-label={t("Search by code")} placeholder={t("Coupon code…")} className="max-w-xs" value={term} onChange={(e) => setTerm(e.target.value)} />
        <Button type="submit" variant="secondary">
          {t("Search")}
        </Button>
      </form>
      {query.error ? (
        <ErrorState error={query.error} />
      ) : (
        <DataTable
          caption={t("Discount usage history")}
          sort={sort}
          onSortChange={setSort}
          rows={query.data?.items}
          isLoading={query.isLoading}
          getRowKey={(r) => r.id}
          empty={<EmptyState title={t("No uses yet")} />}
          page={page}
          pageCount={query.data?.numberOfPages}
          total={query.data?.totalRecord}
          onPageChange={setPage}
          columns={[
            { key: "rule", sortKey: "CartRule.Name", header: t("Discount"), cell: (r) => <Link className="hover:underline" to={`/cart-rules/${r.cartRuleId}`}>{r.cartRuleName}</Link> },
            { key: "code", sortKey: "Coupon.Code", header: t("Code"), className: "font-mono", cell: (r) => r.couponCode ?? "—" },
            { key: "user", sortKey: "User.FullName", header: t("Customers"), cell: (r) => <Link className="hover:underline" to={`/customers/${r.userId}`}>{r.fullName}</Link> },
            { key: "order", sortKey: "OrderId", header: t("Orders"), cell: (r) => <Link className="text-primary hover:underline" to={`/orders/${r.orderId}`}>#{r.orderId}</Link> },
            { key: "created", sortKey: "CreatedOn", header: t("Time"), className: "text-right text-muted-foreground", cell: (r) => formatDateTime(r.createdOn) },
          ]}
        />
      )}
    </>
  )
}
