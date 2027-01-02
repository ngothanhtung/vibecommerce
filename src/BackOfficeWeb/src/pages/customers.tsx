import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { PencilIcon, PlusIcon, ShoppingBagIcon, Trash2Icon, AlertTriangleIcon } from "lucide-react"
import { useEffect, useState, type FormEvent } from "react"
import { Link, useNavigate, useParams, useSearchParams } from "react-router"
import { toast } from "sonner"
import { ApiError, api, fetchGrid } from "@/lib/api"
import { formatDate, formatDateTime, useMoney } from "@/lib/format"
import { ORDER_STATUS, RETURN_STATUS, ROLE_LABEL } from "@/lib/labels"
import { ConfirmAction } from "@/components/confirm"
import { DataTable, useUrlSort } from "@/components/data-table"
import { EmptyState, ErrorState, Field, PageHeader, Section, CheckboxField, SelectInput } from "@/components/common"
import { FilterBar, SearchInput } from "@/components/data-filter"
import { useUrlFilters, type FilterDef } from "@/lib/filters"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { DetailBody, DetailList, DetailRow, DetailSection } from "@/components/detail-section"
import { DialogForm, DialogLoading, DialogView, useRouteDialog } from "@/components/form-dialog"
import { StatusDot } from "@/components/status"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { usePageSize } from "@/lib/ui-store"
import { CustomerRewardPointsSection } from "@/pages/reward-points"
import { affiliateOptionLabel, useAffiliateOptions } from "@/lib/affiliates"
import { locale, t } from "@/lib/i18n"
import { Can, useCan } from "@/lib/session"

type UserRow = { id: number; email: string | null; fullName: string; createdOn: string; roles: string[]; customerGroups: string[] }
type Role = { id: number; name: string }
type UserForm = {
  id: number
  fullName: string
  /** Empty for accounts made at the counter or with an order taken by phone. */
  email: string | null
  phoneNumber: string | null
  password: string | null
  /** Affiliate who referred the customer. */
  affiliateId: number | null
  /** Read only: an anonymous cart's account. */
  isGuest?: boolean
  customerGroupIds: number[]
  createdOn?: string | null
  lastSignedInOn?: string | null
}

/** Customer roles (registered customer, guest); staff roles live on the staff page. */
function useRoles() {
  return useQuery({ queryKey: ["roles", 1], queryFn: () => api<Role[]>("/api/roles?scope=1"), staleTime: Infinity })
}

/** Filters of the customer list (server-side, see UserGridFilter). */
const CUSTOMER_FILTERS: FilterDef[] = [
  {
    key: "group",
    field: "CustomerGroupIds",
    label: t("Customer groups"),
    type: "multi",
    numeric: true,
    load: async () => (await api<{ id: number; name: string }[]>("/api/customergroups")).map((g) => ({ value: String(g.id), label: g.name })),
  },
  { key: "created", field: "Created", label: t("Signed up"), type: "date" },
]

export function CustomerListPage() {
  const queryClient = useQueryClient()
  const roles = useRoles()
  const [params, setParams] = useSearchParams()
  const page = Number(params.get("page") ?? 1)
  const q = params.get("q") ?? ""
  // Default to real customers: guest accounts are created for every anonymous cart.
  const role = params.get("role") ?? "2"
  const filters = useUrlFilters(CUSTOMER_FILTERS)

  const [sort, setSort] = useUrlSort({ predicate: "CreatedOn", reverse: true })
  const pageSize = usePageSize()

  const query = useQuery({
    queryKey: ["users", page, pageSize, sort, q, role, filters.search],
    queryFn: () =>
      fetchGrid<UserRow>("/api/customers/grid", {
        page,
        pageSize,
        search: { Search: q || undefined, RoleId: role === "all" ? undefined : Number(role), ...filters.search },
        sort,
      }),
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
    mutationFn: (u: UserRow) => api(`/api/customers/${u.id}`, { method: "DELETE" }),
    onSuccess: (_, u) => {
      toast.success(t("Deleted the account {0}", [u.email ?? u.fullName]))
      queryClient.invalidateQueries({ queryKey: ["users"] })
    },
  })

  return (
    <>
      <PageHeader
        title={t("Customers")}
        description={t("A guest account is created automatically for every cart without a sign-in, so only registered customers are shown by default. Staff accounts are managed on the Staff page.")}
        actions={
          <Can permission="customers.manage"><Button render={<Link to="/customers/new" />}>
            <PlusIcon aria-hidden /> {t("Add customer")}
          </Button></Can>
        }
      />
      <div className="mb-4">
        <FilterBar defs={CUSTOMER_FILTERS} filters={filters}>
          {/* Registered / guest is a scope (defaults to registered customers), not a removable filter. */}
          <SelectInput
            aria-label={t("Filter by customer type")}
            className="w-48"
            value={role}
            onValueChange={(value) => update({ role: value, page: 1 })}
            options={[{ value: "all", label: t("All customers") }, ...(roles.data ?? []).map((r) => ({ value: r.id, label: ROLE_LABEL[r.name] ?? r.name }))]}
          />
          <SearchInput label={t("Search by name, email or phone")} placeholder={t("Name, email, phone…")} value={q} onChange={(value) => update({ q: value, page: 1 })} />
        </FilterBar>
      </div>
      {query.error ? (
        <ErrorState error={query.error} />
      ) : (
        <DataTable
          caption={t("Customer list")}
          sort={sort}
          onSortChange={setSort}
          rows={query.data?.items}
          isLoading={query.isLoading}
          getRowKey={(u) => u.id}
          rowHref={(u) => `/customers/${u.id}`}
          page={page}
          pageCount={query.data?.numberOfPages ?? 1}
          total={query.data?.totalRecord}
          onPageChange={(next) => update({ page: next })}
          empty={<EmptyState title={t("No matching customers")} description={t("Try another customer type or clear the search.")} />}
          columns={[
            {
              key: "name", sortKey: "FullName",
              header: t("Full name"),
              cell: (u) => (
                <div className="grid">
                  <Link to={`/customers/${u.id}`} className="font-medium hover:text-primary hover:underline">
                    {u.fullName}
                  </Link>
                  <span className="text-xs text-muted-foreground">{u.email}</span>
                </div>
              ),
            },
            {
              key: "roles",
              header: t("Customer type"),
              cell: (u) => (
                <div className="flex flex-wrap gap-1">
                  {u.roles.map((r) => (
                    <Badge key={r} variant="secondary">
                      {ROLE_LABEL[r] ?? r}
                    </Badge>
                  ))}
                </div>
              ),
            },
            { key: "created", sortKey: "CreatedOn", header: t("Created"), className: "text-muted-foreground", cell: (u) => formatDate(u.createdOn) },
            {
              key: "actions",
              header: <span className="sr-only">{t("Actions")}</span>,
              className: "w-24 text-right",
              cell: (u) => (
                <div className="flex justify-end gap-1">
                  <Button variant="ghost" size="icon-sm" aria-label={t("Edit {0}", [u.fullName])} render={<Link to={`/customers/${u.id}/edit`} />}>
                    <PencilIcon />
                  </Button>
                  <ConfirmAction
                    trigger={
                      <Button variant="ghost" size="icon-sm" aria-label={t("Delete {0}", [u.fullName])} className="text-destructive hover:text-destructive">
                        <Trash2Icon />
                      </Button>
                    }
                    title={t("Delete the account {0}?", [u.email ?? u.fullName])}
                    description={t("This person will no longer be able to sign in. Past orders are kept.")}
                    confirmLabel={t("Delete account")}
                    onConfirm={() => remove.mutateAsync(u)}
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

const EMPTY: UserForm = { id: 0, fullName: "", email: "", phoneNumber: null, password: null, affiliateId: null, customerGroupIds: [] }

export function CustomerFormPage() {
  const { id } = useParams()
  const isNew = !id || id === "new"
  const { close } = useRouteDialog()
  const queryClient = useQueryClient()
  const groups = useQuery({ queryKey: ["customergroups-all"], queryFn: () => api<{ id: number; name: string }[]>("/api/customergroups") })
  const affiliates = useAffiliateOptions()
  const detail = useQuery({ queryKey: ["user", id], queryFn: () => api<UserForm>(`/api/customers/${id}`), enabled: !isNew })
  const [form, setForm] = useState<UserForm>(EMPTY)
  const [errors, setErrors] = useState<Record<string, string>>({})

  useEffect(() => {
    if (detail.data) setForm({ ...EMPTY, ...detail.data, password: null })
  }, [detail.data])

  const set = <K extends keyof UserForm>(key: K, value: UserForm[K]) => setForm((f) => ({ ...f, [key]: value }))

  const save = useMutation({
    mutationFn: () => (isNew ? api("/api/customers", { method: "POST", json: form }) : api(`/api/customers/${form.id}`, { method: "PUT", json: form })),
    onSuccess: () => {
      const name = form.email || form.fullName
      toast.success(isNew ? t("Created the account {0}", [name]) : t("Saved the account {0}", [name]))
      queryClient.invalidateQueries({ queryKey: ["users"] })
      queryClient.invalidateQueries({ queryKey: ["user", id] })
      close()
    },
    onError: (error) => {
      if (error instanceof ApiError) setErrors({ form: error.message })
    },
  })

  const emailRequired = isNew || !!detail.data?.email
  const submit = (event: FormEvent) => {
    event.preventDefault()
    // The dialog is nested in the customer detail.
    event.stopPropagation()
    const next: Record<string, string> = {}
    if (!form.fullName.trim()) next.fullName = t("Enter the full name.")
    // An account made without an email may stay without one.
    if (form.email ? !/^\S+@\S+\.\S+$/.test(form.email) : emailRequired) next.email = t("Invalid email.")
    if (isNew && (form.password ?? "").length < 4) next.password = t("The password must have at least 4 characters.")
    setErrors(next)
    if (!Object.keys(next).length) save.mutate()
  }
  if (!isNew && !detail.data) return <DialogLoading title={t("Edit customer")} error={detail.error} />

  return (
    <DialogForm
      title={isNew ? t("Add customer") : form.fullName}
      onSubmit={submit}
      submitting={save.isPending}
      submitLabel={isNew ? t("Create account") : t("Save changes")}
    >
      {errors.form ? (
        <Alert variant="destructive" className="mb-4">
          <AlertTriangleIcon />
          <AlertDescription>{errors.form}</AlertDescription>
        </Alert>
      ) : null}
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Section title={t("Account information")} actions={form.isGuest ? <Badge variant="secondary">{ROLE_LABEL.guest}</Badge> : undefined}>
          <Field label={t("Full name")} htmlFor="fullName" required error={errors.fullName}>
            <Input id="fullName" value={form.fullName} aria-invalid={!!errors.fullName} onChange={(e) => set("fullName", e.target.value)} />
          </Field>
          <Field label="Email" htmlFor="email" required={emailRequired} error={errors.email} hint={emailRequired ? undefined : t("With an email the customer can set a password and sign in.")}>
            <Input id="email" type="email" value={form.email ?? ""} aria-invalid={!!errors.email} onChange={(e) => set("email", e.target.value)} />
          </Field>
          <Field label={t("Phone number")} htmlFor="phone">
            <Input id="phone" type="tel" value={form.phoneNumber ?? ""} onChange={(e) => set("phoneNumber", e.target.value || null)} />
          </Field>
          <Field label={isNew ? t("Password") : t("New password")} htmlFor="password" required={isNew} error={errors.password} hint={isNew ? undefined : t("Leave empty to keep it unchanged.")}>
            <Input id="password" type="password" autoComplete="new-password" value={form.password ?? ""} onChange={(e) => set("password", e.target.value || null)} />
          </Field>
        </Section>
        <Section title={t("Customer groups")}>
          {groups.data?.length ? (
            <div className="grid gap-1.5">
              {groups.data.map((g) => (
                <CheckboxField key={g.id} label={g.name} checked={form.customerGroupIds.includes(g.id)}
                    onCheckedChange={(checked) => set("customerGroupIds", checked ? [...form.customerGroupIds, g.id] : form.customerGroupIds.filter((x) => x !== g.id))} />
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              {t("No groups yet.")}{" "}<Link className="text-primary hover:underline" to="/customer-groups">{t("Create customer group")}</Link>
            </p>
          )}
        </Section>
        <Section title={t("Referring affiliate")} description={t("The affiliate who referred this customer; the customer's next orders are credited to this affiliate.")}>
          <Field label={t("Referred by")} htmlFor="affiliate">
            <SelectInput
              id="affiliate"
              className="w-full"
              value={form.affiliateId}
              onValueChange={(value) => set("affiliateId", value ? Number(value) : null)}
              clearLabel={t("None")}
              options={(affiliates.data ?? []).map((a) => ({ value: a.id, label: affiliateOptionLabel(a) }))}
            />
          </Field>
        </Section>
      </div>
    </DialogForm>
  )
}

type OrderSummary = { orders: number; soldOrders: number; totalSpent: number; averageOrder: number; firstOrderOn: string | null; lastOrderOn: string | null }
type OrderRow = { id: number; createdOn: string; orderStatus: string; orderTotal: number; orderedQuantity: number }
type AddressRow = { id: number; contactName: string | null; phone: string | null; address: string; isDefault: boolean }
type ReturnRow = { id: number; customNumber: string; productName: string; quantity: number; status: string; createdOn: string }

const ORDERS_PER_PAGE = 10

/** Everything about one customer: what they bought, where it goes, their returns and points. Editing is a dialog on top. */
export function CustomerDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const money = useMoney()
  const can = useCan()
  const queryClient = useQueryClient()
  const { close } = useRouteDialog()
  const canManage = can("customers.manage")
  const detail = useQuery({ queryKey: ["user", id], queryFn: () => api<UserForm>(`/api/customers/${id}`) })
  const summary = useQuery({ queryKey: ["orders", "customer", id, "summary"], queryFn: () => api<OrderSummary>(`/api/orders/customers/${id}/summary`), enabled: can("orders.view") })
  const addresses = useQuery({ queryKey: ["user", id, "addresses"], queryFn: () => api<AddressRow[]>(`/api/customers/${id}/addresses`) })
  const groups = useQuery({ queryKey: ["customergroups-all"], queryFn: () => api<{ id: number; name: string }[]>("/api/customergroups") })
  const affiliates = useAffiliateOptions()
  const remove = useMutation({
    mutationFn: () => api(`/api/customers/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success(t("Deleted the account {0}", [detail.data?.email || detail.data?.fullName]))
      queryClient.invalidateQueries({ queryKey: ["users"] })
      close()
    },
  })

  if (!detail.data) return <DialogLoading title={t("Customers")} error={detail.error} />
  const c = detail.data
  const s = summary.data
  const groupNames = (groups.data ?? []).filter((g) => c.customerGroupIds.includes(g.id))
  const affiliate = affiliates.data?.find((a) => a.id === c.affiliateId)
  const edit = canManage ? (
    <DropdownMenuItem onClick={() => navigate("edit")}>
      <PencilIcon aria-hidden /> {t("Edit")}
    </DropdownMenuItem>
  ) : undefined

  return (
    <DialogView
      title={c.fullName}
      description={[c.email, c.phoneNumber].filter(Boolean).join(" · ") || undefined}
      actions={
        <>
          {can("orders.manage") && !c.isGuest ? (
            <Button variant="outline" render={<Link to={`/orders/new?customer=${c.id}`} />}>
              <ShoppingBagIcon aria-hidden /> {t("Create order")}
            </Button>
          ) : null}
          {canManage ? (
            <>
              <Button variant="outline" onClick={() => navigate("edit")}>
                <PencilIcon aria-hidden /> {t("Edit")}
              </Button>
              <ConfirmAction
                trigger={
                  <Button variant="ghost" className="text-destructive hover:text-destructive">
                    <Trash2Icon aria-hidden /> {t("Delete")}
                  </Button>
                }
                title={t("Delete the account {0}?", [c.email || c.fullName])}
                description={t("This person will no longer be able to sign in. Past orders are kept.")}
                confirmLabel={t("Delete account")}
                onConfirm={() => remove.mutateAsync()}
              />
            </>
          ) : null}
        </>
      }
    >
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] 2xl:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="grid min-w-0 content-start gap-4">
          {can("orders.view") ? (
            <>
              <DetailSection title={t("Purchase")}>
                <dl className="grid grid-cols-2 gap-4 p-4 text-sm sm:grid-cols-4">
                  {(
                    [
                      [t("Total spent"), s ? money(s.totalSpent) : null],
                      [t("Orders placed"), s ? s.orders.toLocaleString(locale) : null],
                      [t("Average order"), s ? money(s.averageOrder) : null],
                      [t("Last order"), s ? formatDate(s.lastOrderOn) || "—" : null],
                    ] as const
                  ).map(([label, value]) => (
                    <div key={label} className="grid content-start gap-1">
                      <dt className="text-muted-foreground">{label}</dt>
                      <dd className="text-lg font-medium tabular-nums">{value ?? "…"}</dd>
                    </div>
                  ))}
                </dl>
                {s && s.orders > s.soldOrders ? (
                  <p className="border-t px-4 py-3 text-sm text-muted-foreground">{t("{0} canceled, refunded or unpaid orders are not counted as spent.", [s.orders - s.soldOrders])}</p>
                ) : null}
              </DetailSection>
              <CustomerOrders customerId={c.id} />
            </>
          ) : null}
          {can("returns.view") ? <CustomerReturns customerId={c.id} /> : null}
          <CustomerRewardPointsSection customerId={c.id} />
        </div>
        <div className="grid content-start gap-4">
          <DetailSection title={t("Account")} menu={edit} actions={c.isGuest ? <Badge variant="secondary">{ROLE_LABEL.guest}</Badge> : undefined}>
            <DetailList>
              <DetailRow label="Email">
                {c.email ? (
                  <a className="break-all hover:underline" href={`mailto:${c.email}`}>
                    {c.email}
                  </a>
                ) : null}
              </DetailRow>
              <DetailRow label={t("Phone number")}>
                {c.phoneNumber ? (
                  <a className="hover:underline" href={`tel:${c.phoneNumber}`}>
                    {c.phoneNumber}
                  </a>
                ) : null}
              </DetailRow>
              <DetailRow label={t("Customer groups")}>
                {groupNames.length ? (
                  <span className="flex flex-wrap gap-1">
                    {groupNames.map((g) => (
                      <Badge key={g.id} variant="secondary">
                        {g.name}
                      </Badge>
                    ))}
                  </span>
                ) : null}
              </DetailRow>
              <DetailRow label={t("Referred by")}>{affiliate ? affiliateOptionLabel(affiliate) : null}</DetailRow>
              <DetailRow label={t("Created")}>{formatDateTime(c.createdOn)}</DetailRow>
              <DetailRow label={t("Last sign-in")}>{c.lastSignedInOn ? formatDateTime(c.lastSignedInOn) : null}</DetailRow>
            </DetailList>
          </DetailSection>
          <DetailSection title={t("Shipping address")}>
            {addresses.data?.length ? (
              <ul className="divide-y text-sm">
                {addresses.data.map((a) => (
                  <li key={a.id} className="grid gap-0.5 px-4 py-3">
                    <span className="flex flex-wrap items-center gap-2 font-medium">
                      {[a.contactName, a.phone].filter(Boolean).join(", ")}
                      {a.isDefault ? <Badge variant="secondary">{t("Default")}</Badge> : null}
                    </span>
                    <span className="text-muted-foreground">{a.address}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <DetailBody>
                <p className="text-sm text-muted-foreground">{addresses.error ? addresses.error.message : addresses.data ? t("The customer has not saved an address.") : "…"}</p>
              </DetailBody>
            )}
          </DetailSection>
        </div>
      </div>
    </DialogView>
  )
}

function CustomerOrders({ customerId }: { customerId: number }) {
  const money = useMoney()
  const [page, setPage] = useState(1)
  const query = useQuery({
    queryKey: ["orders", "customer", customerId, page],
    queryFn: () =>
      fetchGrid<OrderRow>("/api/orders/grid", { page, pageSize: ORDERS_PER_PAGE, search: { CustomerId: customerId }, sort: { predicate: "CreatedOn", reverse: true } }),
    placeholderData: keepPreviousData,
  })
  const pages = query.data?.numberOfPages ?? 1
  return (
    <DetailSection title={t("Orders")}>
      {query.error ? (
        <ErrorState error={query.error} />
      ) : query.data && !query.data.items.length ? (
        <DetailBody>
          <p className="text-sm text-muted-foreground">{t("The customer has not ordered yet.")}</p>
        </DetailBody>
      ) : (
        <>
          <ul className="divide-y text-sm">
            {(query.data?.items ?? []).map((o) => (
              <li key={o.id}>
                <Link to={`/orders/${o.id}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-muted/50 sm:grid-cols-[5rem_minmax(0,1fr)_10rem_8rem]">
                  <span className="font-medium">#{o.id}</span>
                  <span className="text-muted-foreground max-sm:order-3">
                    {formatDate(o.createdOn)} · {t("{0} items", [o.orderedQuantity.toLocaleString(locale)])}
                  </span>
                  <span className="max-sm:order-4 max-sm:justify-self-end">
                    <StatusDot tone={ORDER_STATUS[o.orderStatus]?.tone ?? "grey"}>{ORDER_STATUS[o.orderStatus]?.label ?? o.orderStatus}</StatusDot>
                  </span>
                  <span className="text-right font-medium tabular-nums">{money(o.orderTotal)}</span>
                </Link>
              </li>
            ))}
          </ul>
          {pages > 1 ? (
            <div className="flex items-center justify-end gap-2 border-t px-4 py-2 text-sm">
              <span className="text-muted-foreground">{t("Page {0}/{1}", [page, pages])}</span>
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                {t("Previous page")}
              </Button>
              <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>
                {t("Next page")}
              </Button>
            </div>
          ) : null}
        </>
      )}
    </DetailSection>
  )
}

/** Only shown for customers who sent something back. */
function CustomerReturns({ customerId }: { customerId: number }) {
  const query = useQuery({
    queryKey: ["return-requests", "customer", customerId],
    queryFn: () => fetchGrid<ReturnRow>("/api/return-requests/grid", { page: 1, pageSize: 20, search: { CustomerId: customerId }, sort: { predicate: "CreatedOn", reverse: true } }),
  })
  const rows = query.data?.items ?? []
  if (!rows.length) return null
  return (
    <DetailSection title={t("Return requests")}>
      <DetailList>
        {rows.map((r) => (
          <DetailRow
            key={r.id}
            label={
              <Link to={`/return-requests/${r.id}`} className="text-primary hover:underline">
                #{r.customNumber}
              </Link>
            }
            hint={formatDate(r.createdOn)}
          >
            <span className="grid gap-1">
              <span>
                {r.productName} <span className="text-muted-foreground tabular-nums">× {r.quantity}</span>
              </span>
              <StatusDot tone={RETURN_STATUS[r.status]?.tone ?? "grey"}>{RETURN_STATUS[r.status]?.label ?? r.status}</StatusDot>
            </span>
          </DetailRow>
        ))}
      </DetailList>
    </DetailSection>
  )
}
