import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { BanIcon, CheckIcon, CopyIcon, PlusIcon, Trash2Icon, WalletIcon } from "lucide-react"
import { useState } from "react"
import { Link, useParams, useSearchParams } from "react-router"
import { toast } from "sonner"
import { api, fetchGrid } from "@/lib/api"
import { formatDate, formatDateTime, useMoney, noteHtml } from "@/lib/format"
import { locale, t } from "@/lib/i18n"
import { ORDER_STATUS } from "@/lib/labels"
import { AFFILIATE_STATUS, COMMISSION_STATUS, statusOptions, useAffiliateSettings, useAffiliateTiers } from "@/lib/affiliates"
import { useUrlFilters, type FilterDef } from "@/lib/filters"
import { usePageSize } from "@/lib/ui-store"
import { DataTable, formatSort, parseSort, type SortValue } from "@/components/data-table"
import { EmptyState, ErrorState, Field, PageHeader, Section, SelectInput, SwitchField } from "@/components/common"
import { FilterBar, SearchInput } from "@/components/data-filter"
import { ConfirmAction } from "@/components/confirm"
import { DialogForm, DialogLoading, useRouteDialog } from "@/components/form-dialog"
import { DetailList, DetailRow, DetailSection, SectionMenu } from "@/components/detail-section"
import { StatusChip, StatusDot } from "@/components/status"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"
import { RichTextEditor } from "@/components/rich-text-editor"
import { NumberInput } from "@/components/number-input"
import { Textarea } from "@/components/ui/textarea"
import { CommissionTable, NoteDialog, PayoutTable } from "@/pages/affiliate-program"
import { Can } from "@/lib/session"

type AffiliateRow = {
  id: number
  name: string
  email: string | null
  phone: string | null
  company: string | null
  friendlyUrlName: string | null
  status: number
  userId: number | null
  commissionRate: number | null
  tierId: number | null
  tierName: string | null
  customerCount: number
  orderCount: number
  earnedCommission: number
  createdOn: string
}

/** AffiliateForm (PUT/POST api/affiliates). */
type AffiliateForm = {
  /** AffiliateStatus: 10 pending, 20 active, 30 suspended, 40 rejected. */
  status: number
  statusReason: string
  contactName: string
  email: string
  phone: string
  company: string
  addressLine1: string
  addressLine2: string
  countryId: string
  stateOrProvinceId: number | null
  districtId: number | null
  city: string
  zipCode: string
  friendlyUrlName: string
  adminComment: string
  /** Own commission percent; null = the tier's, else the default of the settings. */
  commissionRate: number | null
  /** Tier chosen by the store, used with isTierLocked (else the sales decide). */
  tierId: number | null
  isTierLocked: boolean
  channels: string
  payoutBankName: string
  payoutAccountNumber: string
  payoutAccountHolder: string
  /** Email of the registered customer account behind the affiliate. */
  userEmail: string
}

type AffiliateDetail = { [K in keyof AffiliateForm]: AffiliateForm[K] | null } & {
  id: number
  userId: number | null
  userName: string | null
  createdOn: string
  latestUpdatedOn: string
  approvedOn: string | null
  termsAcceptedOn: string | null
  effectiveCommissionRate: number
  /** AffiliateRateSource of effectiveCommissionRate: 0 default, 1 tier, 2 own rate. */
  rateSource: number
  tierName: string | null
  tierSales: number
  nextTierName: string | null
  nextTierRemaining: number | null
  url: string
  friendlyUrl: string | null
  stats: {
    clicks: number
    customerCount: number
    guestCount: number
    orderCount: number
    orderTotal: number
    lostOrderCount: number
    pendingCommission: number
    availableCommission: number
    inPayoutCommission: number
    paidCommission: number
  }
}

type AffiliateCustomer = { id: number; fullName: string; email: string; orderCount: number; affiliateAssignedOn: string | null; createdOn: string }
type AffiliateOrder = {
  id: number
  createdOn: string
  customerId: number
  customerName: string
  orderStatus: string
  orderTotal: number
  commissionAmount: number | null
  commissionStatus: number | null
  /** Adjustments after the payout (clawbacks are negative). */
  adjustmentAmount: number | null
}
type ShortLink = { id: number; code: string; url: string; path: string; name: string | null; source: string | null; clicks: number; lastClickedOn: string | null; createdOn: string }
type Named = { id: number | string; name: string }

const FILTERS: FilterDef[] = [
  {
    key: "status",
    field: "Statuses",
    label: t("Status"),
    type: "multi",
    numeric: true,
    options: statusOptions(AFFILIATE_STATUS),
  },
  { key: "created", field: "Created", label: t("Created"), type: "date" },
]

/** "Promotions > Affiliates" (nopCommerce affiliates): partners whose links bring customers and orders. */
export function AffiliateListPage() {
  const [params, setParams] = useSearchParams()
  const page = Number(params.get("page") ?? 1)
  const q = params.get("q") ?? ""
  const sort = parseSort(params.get("sort"), { predicate: "CreatedOn", reverse: true })
  const filters = useUrlFilters(FILTERS)
  const search = { Search: q || undefined, ...filters.search }
  const pageSize = usePageSize()
  const money = useMoney()

  const query = useQuery({
    queryKey: ["affiliates", page, pageSize, search, sort],
    queryFn: () => fetchGrid<AffiliateRow>("/api/affiliates/grid", { page, pageSize, search, sort }),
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
  const filtered = q !== "" || Object.keys(filters.values).length > 0

  return (
    <>
      <PageHeader
        title={t("Affiliates")}
        description={t("Customers (or partners) promote the store with their own links. Orders of the customers who followed a link inside the attribution window earn the affiliate a commission. Customers apply from their account page; applications show as “Pending”.")}
        actions={
          <Can permission="affiliates.manage"><Button render={<Link to="/affiliates/new" />}>
            <PlusIcon aria-hidden /> {t("Add affiliate")}
          </Button></Can>
        }
      />
      <div className="mb-4">
        <FilterBar defs={FILTERS} filters={filters}>
          <SearchInput
            label={t("Search affiliates")}
            placeholder={t("Name, email, phone, company…")}
            value={q}
            onChange={(value) => update({ q: value, page: 1 })}
          />
        </FilterBar>
      </div>
      {query.error ? (
        <ErrorState error={query.error} />
      ) : (
        <DataTable
          caption={t("Affiliates")}
          rows={query.data?.items}
          isLoading={query.isLoading}
          getRowKey={(r) => r.id}
          page={page}
          pageCount={query.data?.numberOfPages ?? 1}
          total={query.data?.totalRecord}
          onPageChange={(next) => update({ page: next })}
          sort={sort}
          onSortChange={(next) => update({ sort: formatSort(next), page: 1 })}
          rowHref={(r) => `/affiliates/${r.id}`}
          empty={
            <EmptyState
              title={filtered ? t("No affiliates match the filters") : t("No affiliates yet")}
              description={filtered ? undefined : t("Add an affiliate, then send them their referral link.")}
              action={
                filtered ? (
                  <Button variant="outline" onClick={() => setParams(new URLSearchParams())}>
                    {t("Clear filters")}
                  </Button>
                ) : undefined
              }
            />
          }
          columns={[
            {
              key: "name",
              sortKey: "Address.ContactName",
              header: t("Affiliates"),
              cell: (r) => (
                <span className="grid">
                  <Link className="font-medium hover:underline" to={`/affiliates/${r.id}`}>
                    {r.name}
                  </Link>
                  {r.company ? <span className="text-muted-foreground">{r.company}</span> : null}
                </span>
              ),
            },
            {
              key: "contact",
              sortKey: "Email",
              header: t("Contacts"),
              cell: (r) => (
                <span className="grid">
                  <span>{r.email ?? <span className="text-muted-foreground">—</span>}</span>
                  {r.phone ? <span className="text-muted-foreground">{r.phone}</span> : null}
                </span>
              ),
            },
            {
              key: "link",
              sortKey: "FriendlyUrlName",
              header: t("Link code"),
              cell: (r) => <span className="font-mono">{r.friendlyUrlName ?? `affiliateid=${r.id}`}</span>,
            },
            {
              key: "status",
              sortKey: "Status",
              header: t("Status"),
              cell: (r) => <StatusDot tone={AFFILIATE_STATUS[r.status]?.tone ?? "grey"}>{AFFILIATE_STATUS[r.status]?.label ?? r.status}</StatusDot>,
            },
            {
              key: "rate",
              sortKey: "CommissionRate",
              header: t("Commission"),
              className: "text-right tabular-nums",
              cell: (r) =>
                r.commissionRate !== null ? (
                  `${r.commissionRate.toLocaleString(locale)}%`
                ) : (
                  <span className="text-muted-foreground">{r.tierName ? t("tier {0}", [r.tierName]) : t("default")}</span>
                ),
            },
            { key: "customers", header: t("Customers"), className: "text-right tabular-nums", cell: (r) => r.customerCount },
            { key: "orders", header: t("Orders"), className: "text-right tabular-nums", cell: (r) => r.orderCount },
            { key: "earned", header: t("Earned"), className: "text-right tabular-nums", cell: (r) => money(r.earnedCommission) },
            {
              key: "created",
              sortKey: "CreatedOn",
              header: t("Created"),
              cell: (r) => <span title={formatDateTime(r.createdOn)}>{formatDate(r.createdOn)}</span>,
            },
          ]}
        />
      )}
    </>
  )
}

const EMPTY_FORM: AffiliateForm = {
  status: 20,
  statusReason: "",
  contactName: "",
  email: "",
  phone: "",
  company: "",
  addressLine1: "",
  addressLine2: "",
  countryId: "VN",
  stateOrProvinceId: null,
  districtId: null,
  city: "",
  zipCode: "",
  friendlyUrlName: "",
  adminComment: "",
  commissionRate: null,
  tierId: null,
  isTierLocked: false,
  channels: "",
  payoutBankName: "",
  payoutAccountNumber: "",
  payoutAccountHolder: "",
  userEmail: "",
}

function toForm(a: AffiliateDetail): AffiliateForm {
  return {
    status: a.status ?? 20,
    statusReason: a.statusReason ?? "",
    contactName: a.contactName ?? "",
    email: a.email ?? "",
    phone: a.phone ?? "",
    company: a.company ?? "",
    addressLine1: a.addressLine1 ?? "",
    addressLine2: a.addressLine2 ?? "",
    countryId: a.countryId ?? "VN",
    stateOrProvinceId: a.stateOrProvinceId,
    districtId: a.districtId,
    city: a.city ?? "",
    zipCode: a.zipCode ?? "",
    friendlyUrlName: a.friendlyUrlName ?? "",
    adminComment: noteHtml(a.adminComment),
    commissionRate: a.commissionRate,
    tierId: a.tierId,
    isTierLocked: a.isTierLocked ?? false,
    channels: a.channels ?? "",
    payoutBankName: a.payoutBankName ?? "",
    payoutAccountNumber: a.payoutAccountNumber ?? "",
    payoutAccountHolder: a.payoutAccountHolder ?? "",
    userEmail: a.userEmail ?? "",
  }
}

/** Route dialog "/affiliates/new" and "/affiliates/:id". */
export function AffiliateFormPage() {
  const { id } = useParams()
  const isNew = id === "new"
  const affiliate = useQuery({ queryKey: ["affiliate", id], queryFn: () => api<AffiliateDetail>(`/api/affiliates/${id}`), enabled: !isNew })
  if (isNew) return <AffiliateEditor />
  if (!affiliate.data) return <DialogLoading title={t("Affiliates")} error={affiliate.error} />
  // Keyed by the saved state, so the form starts over from the server's values after each save.
  return <AffiliateEditor key={affiliate.data.latestUpdatedOn} affiliate={affiliate.data} />
}

function AffiliateEditor({ affiliate }: { affiliate?: AffiliateDetail }) {
  const money = useMoney()
  const { close } = useRouteDialog()
  const queryClient = useQueryClient()
  const settings = useAffiliateSettings()
  const tiers = useAffiliateTiers()
  const [form, setForm] = useState<AffiliateForm>(affiliate ? toForm(affiliate) : EMPTY_FORM)
  const [error, setError] = useState<string | null>(null)
  const [rejecting, setRejecting] = useState(false)
  const set = <K extends keyof AffiliateForm>(key: K, value: AffiliateForm[K]) => setForm((f) => ({ ...f, [key]: value }))

  const countries = useQuery({ queryKey: ["countries-all"], queryFn: () => api<Named[]>("/api/countries") })
  const states = useQuery({
    queryKey: ["states", form.countryId],
    queryFn: () => api<Named[]>(`/api/countries/${form.countryId}/states-provinces`),
    enabled: !!form.countryId,
  })
  const districts = useQuery({
    queryKey: ["districts", form.stateOrProvinceId],
    queryFn: () => api<Named[]>(`/api/states-provinces/${form.stateOrProvinceId}/districts`),
    enabled: !!form.stateOrProvinceId,
  })

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["affiliates"] })
    queryClient.invalidateQueries({ queryKey: ["affiliate-options"] })
    queryClient.invalidateQueries({ queryKey: ["affiliate-dashboard"] })
    if (affiliate) queryClient.invalidateQueries({ queryKey: ["affiliate", String(affiliate.id)] })
  }
  const save = useMutation({
    mutationFn: () => (affiliate ? api(`/api/affiliates/${affiliate.id}`, { method: "PUT", json: form }) : api("/api/affiliates", { method: "POST", json: form })),
    onSuccess: () => {
      toast.success(affiliate ? t("Affiliate saved") : t("Affiliate added"))
      refresh()
      close()
    },
  })
  const remove = useMutation({
    mutationFn: () => api(`/api/affiliates/${affiliate?.id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success(t("Affiliate deleted"))
      refresh()
      close()
    },
  })
  const approve = useMutation({
    mutationFn: () => api(`/api/affiliates/${affiliate?.id}/approve`, { method: "POST" }),
    onSuccess: () => {
      toast.success(t("Affiliate approved"))
      refresh()
    },
  })
  const createPayout = useMutation({
    mutationFn: () => api<{ id: number }>("/api/affiliate-payouts", { method: "POST", json: { affiliateId: affiliate?.id } }),
    onSuccess: () => {
      toast.success(t("Payout request created"))
      refresh()
      queryClient.invalidateQueries({ queryKey: ["affiliate-payouts"] })
      queryClient.invalidateQueries({ queryKey: ["affiliate-commissions"] })
    },
  })

  const submit = () => {
    if (!form.contactName.trim()) return setError(t("Enter the affiliate's name."))
    if (!form.stateOrProvinceId) return setError(t("Choose a country and a state / province."))
    setError(null)
    save.mutate()
  }

  const status = affiliate ? AFFILIATE_STATUS[affiliate.status ?? 20] : undefined
  const isApplication = affiliate?.status === 10
  const defaultRate = settings.data?.defaultCommissionRate

  return (
    <DialogForm
      title={affiliate ? form.contactName || t("Affiliates") : t("Add affiliate")}
      description={affiliate ? t("Created {0} · updated {1}", [formatDateTime(affiliate.createdOn), formatDateTime(affiliate.latestUpdatedOn)]) : undefined}
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
      submitting={save.isPending}
      submitLabel={affiliate ? t("Save") : t("Add affiliate")}
      extra={
        affiliate ? (
          <ConfirmAction
            trigger={
              <Button type="button" variant="ghost" className="text-destructive hover:text-destructive">
                <Trash2Icon aria-hidden /> {t("Delete")}
              </Button>
            }
            title={t("Delete affiliate?")}
            description={t("The affiliate links stop working. Customers, orders and commissions already recorded keep the affiliate.")}
            confirmLabel={t("Delete")}
            onConfirm={() => remove.mutateAsync()}
          />
        ) : undefined
      }
    >
      {error ? <p className="mb-4 text-sm text-destructive">{error}</p> : null}
      {isApplication ? (
        <Alert className="mb-4">
          <AlertTitle>{t("Applications waiting for approval")}</AlertTitle>
          <AlertDescription>
            <p>
              {affiliate?.termsAcceptedOn
                ? t("The customer applied on {0} and accepted the terms. Check their channels below before approving.", [formatDateTime(affiliate.createdOn)])
                : t("The customer applied on {0}. Check their channels below before approving.", [formatDateTime(affiliate?.createdOn ?? "")])}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button type="button" size="sm" disabled={approve.isPending} onClick={() => approve.mutate()}>
                <CheckIcon aria-hidden /> {t("Approve")}
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => setRejecting(true)}>
                <BanIcon aria-hidden /> {t("Reject")}
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      ) : null}
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="grid content-start gap-4">
          <Section title={t("Affiliates")} actions={status ? <StatusChip tone={status.tone}>{status.label}</StatusChip> : undefined}>
            <Field label={t("Status")} htmlFor="af-status" hint={t("Suspended / rejected: links no longer attach new customers and new orders earn no commission.")}>
              <SelectInput
                id="af-status"
                className="w-full"
                value={form.status}
                onValueChange={(value) => set("status", Number(value))}
                options={statusOptions(AFFILIATE_STATUS)}
              />
            </Field>
            {form.status === 30 || form.status === 40 ? (
              <Field label={t("Reason")} htmlFor="af-reason" hint={t("The affiliate sees this reason on their affiliate page.")}>
                <Textarea id="af-reason" rows={2} maxLength={1000} value={form.statusReason} onChange={(e) => set("statusReason", e.target.value)} />
              </Field>
            ) : null}
            <Field label={t("Affiliate name")} htmlFor="af-name" required>
              <Input id="af-name" maxLength={450} value={form.contactName} onChange={(e) => set("contactName", e.target.value)} />
            </Field>
            <Field label="Email" htmlFor="af-email">
              <Input id="af-email" type="email" maxLength={450} value={form.email} onChange={(e) => set("email", e.target.value)} />
            </Field>
            <Field label={t("Phone")} htmlFor="af-phone">
              <Input id="af-phone" type="tel" maxLength={450} value={form.phone} onChange={(e) => set("phone", e.target.value)} />
            </Field>
            <Field label={t("Company")} htmlFor="af-company">
              <Input id="af-company" maxLength={450} value={form.company} onChange={(e) => set("company", e.target.value)} />
            </Field>
            <Field
              label={t("Customer account")}
              htmlFor="af-user"
              hint={
                affiliate?.userId
                  ? t("Linked to the account {0}. The affiliate sees commissions and requests payouts from their account page.", [affiliate.userName ?? ""])
                  : t("Email of a registered account, so the affiliate can follow commissions from their account page. Leave empty if none.")
              }
            >
              {affiliate?.userId ? (
                <div className="flex items-center gap-2">
                  <Input id="af-user" type="email" maxLength={450} value={form.userEmail} onChange={(e) => set("userEmail", e.target.value)} />
                  <Button type="button" variant="outline" render={<Link to={`/customers/${affiliate.userId}`} />}>
                    {t("View")}
                  </Button>
                </div>
              ) : (
                <Input id="af-user" type="email" maxLength={450} value={form.userEmail} onChange={(e) => set("userEmail", e.target.value)} />
              )}
            </Field>
            <Field label={t("Channels")} htmlFor="af-channels" hint={t("Social pages, websites… where the affiliate shares links.")}>
              <Textarea id="af-channels" rows={2} maxLength={2000} value={form.channels} onChange={(e) => set("channels", e.target.value)} />
            </Field>
          </Section>

          <Section title={t("Commission and payouts")}>
            <Field
              label={t("Own commission rate (%)")}
              htmlFor="af-rate"
              hint={
                defaultRate !== undefined
                  ? t("Leave empty = the tier's rate, or the default ({0}%) without a tier. Products with a commission rule still use the rule.", [defaultRate.toLocaleString(locale)])
                  : t("Leave empty = the tier's rate, or the default without a tier.")
              }
            >
              <NumberInput id="af-rate" decimals={2} min={0} max={100} value={form.commissionRate} onValueChange={(value) => set("commissionRate", value)} />
            </Field>
            {tiers.data?.length ? (
              <>
                <SwitchField
                  id="af-tier-lock"
                  label={t("Fixed tier")}
                  description={t("On: keep the chosen tier whatever the sales. Off: the tier follows approved sales.")}
                  checked={form.isTierLocked}
                  onCheckedChange={(value) => setForm((f) => ({ ...f, isTierLocked: value, tierId: value ? (f.tierId ?? affiliate?.tierId ?? null) : f.tierId }))}
                />
                {form.isTierLocked ? (
                  <Field label={t("Tiers")} htmlFor="af-tier">
                    <SelectInput
                      id="af-tier"
                      className="w-full"
                      value={form.tierId}
                      onValueChange={(value) => set("tierId", value ? Number(value) : null)}
                      clearLabel={t("No tier")}
                      options={tiers.data.map((tier) => ({ value: tier.id, label: `${tier.name} · ${tier.rate.toLocaleString(locale)}%` }))}
                    />
                  </Field>
                ) : null}
              </>
            ) : null}
            <Field label={t("Bank")} htmlFor="af-bank">
              <Input id="af-bank" maxLength={450} value={form.payoutBankName} onChange={(e) => set("payoutBankName", e.target.value)} />
            </Field>
            <Field label={t("Account number")} htmlFor="af-account">
              <Input id="af-account" className="font-mono" maxLength={450} value={form.payoutAccountNumber} onChange={(e) => set("payoutAccountNumber", e.target.value)} />
            </Field>
            <Field label={t("Account holder")} htmlFor="af-holder">
              <Input id="af-holder" maxLength={450} value={form.payoutAccountHolder} onChange={(e) => set("payoutAccountHolder", e.target.value)} />
            </Field>
          </Section>

          <Section title={t("Address")}>
            <Field label={t("Country")} htmlFor="af-country" required>
              <SelectInput
                id="af-country"
                className="w-full"
                value={form.countryId}
                onValueChange={(value) => setForm((f) => ({ ...f, countryId: value, stateOrProvinceId: null, districtId: null }))}
                placeholder={t("Choose a country")}
                options={(countries.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
              />
            </Field>
            <Field label={t("State / province")} htmlFor="af-state" required>
              <SelectInput
                id="af-state"
                className="w-full"
                value={form.stateOrProvinceId}
                onValueChange={(value) => setForm((f) => ({ ...f, stateOrProvinceId: value ? Number(value) : null, districtId: null }))}
                placeholder={t("Choose a state / province")}
                options={(states.data ?? []).map((s) => ({ value: s.id, label: s.name }))}
              />
            </Field>
            <Field label={t("Ward / commune")} htmlFor="af-district">
              <SelectInput
                id="af-district"
                className="w-full"
                value={form.districtId}
                onValueChange={(value) => set("districtId", value ? Number(value) : null)}
                clearLabel={t("No selection")}
                options={(districts.data ?? []).map((d) => ({ value: d.id, label: d.name }))}
              />
            </Field>
            <Field label={t("Address")} htmlFor="af-line1">
              <Input id="af-line1" maxLength={450} value={form.addressLine1} onChange={(e) => set("addressLine1", e.target.value)} />
            </Field>
            <Field label={t("Address (line 2)")} htmlFor="af-line2">
              <Input id="af-line2" maxLength={450} value={form.addressLine2} onChange={(e) => set("addressLine2", e.target.value)} />
            </Field>
            <Field label={t("City")} htmlFor="af-city">
              <Input id="af-city" maxLength={450} value={form.city} onChange={(e) => set("city", e.target.value)} />
            </Field>
            <Field label={t("Postal code")} htmlFor="af-zip">
              <Input id="af-zip" maxLength={450} value={form.zipCode} onChange={(e) => set("zipCode", e.target.value)} />
            </Field>
          </Section>
        </div>

        <div className="grid content-start gap-4">
          {affiliate ? (
            <DetailSection
              title={t("Commission")}
              description={t("Current rate: {0}% ({1}); products with a commission rule use the rule.", [
                affiliate.effectiveCommissionRate.toLocaleString(locale),
                affiliate.rateSource === 2 ? t("own rate") : affiliate.rateSource === 1 ? t("tier {0}", [affiliate.tierName ?? ""]) : t("default"),
              ])}
              actions={
                affiliate.stats.availableCommission > 0 && affiliate.stats.inPayoutCommission === 0 ? (
                  <Button type="button" size="sm" variant="outline" disabled={createPayout.isPending} onClick={() => createPayout.mutate()}>
                    <WalletIcon aria-hidden /> {t("Create payout request")}
                  </Button>
                ) : undefined
              }
            >
              <DetailList>
                {tiers.data?.length ? (
                  <DetailRow
                    label={t("Tiers")}
                    hint={
                      affiliate.nextTierName
                        ? t("Approved sales {0}; {1} more to reach {2}.", [money(affiliate.tierSales), money(affiliate.nextTierRemaining ?? 0), affiliate.nextTierName])
                        : t("Approved sales {0}.", [money(affiliate.tierSales)])
                    }
                  >
                    {affiliate.tierName ?? <span className="text-muted-foreground">{t("No tier yet")}</span>}
                    {affiliate.isTierLocked ? <span className="text-muted-foreground"> · {t("fixed")}</span> : null}
                  </DetailRow>
                ) : null}
                <DetailRow label={t("Pending approval")}>
                  <span className="tabular-nums">{money(affiliate.stats.pendingCommission)}</span>
                </DetailRow>
                <DetailRow label={t("Approved, not paid out")}>
                  <span className="tabular-nums">{money(affiliate.stats.availableCommission)}</span>
                </DetailRow>
                <DetailRow label={t("In a payout request")}>
                  <span className="tabular-nums">{money(affiliate.stats.inPayoutCommission)}</span>
                </DetailRow>
                <DetailRow label={t("Paid out")}>
                  <span className="tabular-nums">{money(affiliate.stats.paidCommission)}</span>
                </DetailRow>
              </DetailList>
            </DetailSection>
          ) : null}

          <Section title={t("Referral links")} description={t("A link may point to any page of the store as long as it keeps the affiliateid or affiliate parameter.")}>
            <Field
              label={t("Friendly name in the link")}
              htmlFor="af-friendly"
              hint={t("Optional. Lower-case letters without accents, digits and hyphens, e.g. mom-blog; leave empty to use only the id link.")}
            >
              <Input id="af-friendly" className="font-mono" maxLength={200} autoComplete="off" value={form.friendlyUrlName} onChange={(e) => set("friendlyUrlName", e.target.value)} />
            </Field>
            {affiliate ? (
              <>
                <CopyField id="af-url" label={t("Link by id")} value={affiliate.url} />
                {affiliate.friendlyUrl ? <CopyField id="af-friendly-url" label={t("Link by name")} value={affiliate.friendlyUrl} /> : null}
              </>
            ) : (
              <p className="text-sm text-muted-foreground">{t("The links appear once the affiliate is saved.")}</p>
            )}
          </Section>

          {affiliate ? (
            <DetailSection title={t("Performance")}>
              <DetailList>
                <DetailRow label={t("Visits")} hint={t("Link visits (each visitor counted once a day).")}>
                  <span className="tabular-nums">{affiliate.stats.clicks.toLocaleString(locale)}</span>
                </DetailRow>
                <DetailRow label={t("Referred customers")}>{affiliate.stats.customerCount}</DetailRow>
                <DetailRow label={t("Unregistered visitors")} hint={t("Opened the link without an account yet; they become referred customers when they register or sign in.")}>
                  {affiliate.stats.guestCount}
                </DetailRow>
                <DetailRow label={t("Orders")} hint={affiliate.stats.lostOrderCount ? t("{0} canceled, refunded or failed payment", [affiliate.stats.lostOrderCount]) : undefined}>
                  {affiliate.stats.orderCount}
                </DetailRow>
                <DetailRow label={t("Revenue")} hint={t("Total of the orders that were not canceled, refunded or failed payment.")}>
                  <span className="tabular-nums">{money(affiliate.stats.orderTotal)}</span>
                </DetailRow>
                <DetailRow label={t("Approved on")}>{affiliate.approvedOn ? formatDateTime(affiliate.approvedOn) : null}</DetailRow>
              </DetailList>
            </DetailSection>
          ) : null}

          <Section title={t("Staff notes")} description={t("Only administrators see it, e.g. a special agreement with the affiliate.")}>
            <Field label={t("Note")} htmlFor="af-comment">
              <RichTextEditor id="af-comment" mediaSource="affiliates" minHeight="8rem" value={form.adminComment} onChange={(v) => set("adminComment", v)} />
            </Field>
          </Section>
        </div>
      </div>

      {affiliate ? (
        <div className="mt-4 grid gap-4">
          <AffiliateCommissions affiliateId={affiliate.id} />
          <AffiliatePayouts affiliateId={affiliate.id} />
          <AffiliateShortLinks affiliateId={affiliate.id} />
          <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <AffiliateCustomers affiliateId={affiliate.id} />
            <AffiliateOrders affiliateId={affiliate.id} />
          </div>
        </div>
      ) : null}

      {affiliate ? (
        <NoteDialog
          open={rejecting}
          onOpenChange={setRejecting}
          title={t("Reject the application?")}
          description={t("The customer gets an email with the reason and can apply again later.")}
          label={t("Reason")}
          required={false}
          confirmLabel={t("Reject")}
          destructive
          onConfirm={async (reason) => {
            await api(`/api/affiliates/${affiliate.id}/reject`, { method: "POST", json: { reason } })
            toast.success(t("Application rejected"))
            refresh()
          }}
        />
      ) : null}
    </DialogForm>
  )
}

function AffiliateCommissions({ affiliateId }: { affiliateId: number }) {
  const grid = usePanelGrid({ predicate: "CreatedOn", reverse: true })
  return (
    <Section title={t("Commission")} description={t("One line per order of a referred customer.")}>
      <CommissionTable
        search={{ AffiliateId: affiliateId }}
        hideAffiliate
        page={grid.page}
        onPageChange={grid.setPage}
        sort={grid.sort}
        onSortChange={grid.setSort}
        empty={<EmptyState title={t("No commissions yet")} />}
      />
    </Section>
  )
}

function AffiliatePayouts({ affiliateId }: { affiliateId: number }) {
  const grid = usePanelGrid({ predicate: "CreatedOn", reverse: true })
  return (
    <Section title={t("Payouts")}>
      <PayoutTable
        search={{ AffiliateId: affiliateId }}
        hideAffiliate
        page={grid.page}
        onPageChange={grid.setPage}
        sort={grid.sort}
        onSortChange={grid.setSort}
        empty={<EmptyState title={t("No payouts yet")} />}
      />
    </Section>
  )
}

/** Read-only link with a copy button. */
/** The affiliate's short links (created on the storefront): opens, QR-friendly URL, delete. */
function AffiliateShortLinks({ affiliateId }: { affiliateId: number }) {
  const queryClient = useQueryClient()
  const links = useQuery({ queryKey: ["affiliate-short-links", affiliateId], queryFn: () => api<ShortLink[]>(`/api/affiliates/${affiliateId}/short-links`) })
  const [deleting, setDeleting] = useState<ShortLink | null>(null)
  return (
    <Section title={t("Short links")} description={t("Created by the affiliate on the affiliate page (with a QR code) to share each post; every open is counted.")}>
      {links.error ? (
        <ErrorState error={links.error} />
      ) : !links.data ? (
        <Skeleton className="h-24" />
      ) : links.data.length === 0 ? (
        <EmptyState title={t("No short links yet")} />
      ) : (
        <div className="overflow-hidden rounded-lg border">
          <Table aria-label={t("Short links")}>
            <TableHeader>
              <TableRow className="bg-muted/50 hover:bg-muted/50">
                <TableHead className="pl-4">{t("Link")}</TableHead>
                <TableHead>{t("Target page")}</TableHead>
                <TableHead className="text-right">{t("Opens")}</TableHead>
                <TableHead>{t("Last opened")}</TableHead>
                <TableHead className="w-12 pr-4">
                  <span className="sr-only">{t("Actions")}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {links.data.map((link) => (
                <TableRow key={link.id}>
                  <TableCell className="pl-4">
                    <span className="grid">
                      <a className="font-mono hover:underline" href={link.url} target="_blank" rel="noreferrer">
                        /go/{link.code}
                      </a>
                      {link.name ? <span className="text-muted-foreground">{link.name}</span> : null}
                    </span>
                  </TableCell>
                  <TableCell>
                    <span className="grid">
                      <span className="max-w-80 truncate font-mono" title={link.path}>
                        {link.path}
                      </span>
                      {link.source ? <span className="text-muted-foreground">utm_source={link.source}</span> : null}
                    </span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{link.clicks.toLocaleString(locale)}</TableCell>
                  <TableCell>{link.lastClickedOn ? <span title={formatDateTime(link.lastClickedOn)}>{formatDate(link.lastClickedOn)}</span> : <span className="text-muted-foreground">—</span>}</TableCell>
                  <TableCell className="pr-4">
                    <SectionMenu label={`/go/${link.code}`}>
                      <DropdownMenuItem variant="destructive" onClick={() => setDeleting(link)}>
                        <Trash2Icon aria-hidden /> {t("Delete link")}
                      </DropdownMenuItem>
                    </SectionMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <ConfirmAction
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t("Delete link /go/{0}?", [deleting?.code ?? ""])}
        description={t("Shared copies will lead to the home page and no longer credit the affiliate.")}
        confirmLabel={t("Delete link")}
        onConfirm={async () => {
          await api(`/api/affiliates/${affiliateId}/short-links/${deleting?.id}`, { method: "DELETE" })
          toast.success(t("Link deleted"))
          queryClient.invalidateQueries({ queryKey: ["affiliate-short-links", affiliateId] })
        }}
      />
    </Section>
  )
}

function CopyField({ id, label, value }: { id: string; label: string; value: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    await navigator.clipboard.writeText(value)
    setCopied(true)
    toast.success(t("Link copied"))
    setTimeout(() => setCopied(false), 1500)
  }
  return (
    <Field label={label} htmlFor={id}>
      <InputGroup>
        <InputGroupInput id={id} className="font-mono" readOnly value={value} onFocus={(e) => e.target.select()} />
        <InputGroupAddon align="inline-end">
          <InputGroupButton type="button" aria-label={t("Copy link")} onClick={copy}>
            {copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </Field>
  )
}

/** Paged grid state of a panel inside the dialog (not kept in the URL). */
function usePanelGrid(defaultSort: SortValue) {
  const [page, setPage] = useState(1)
  const [sort, setSort] = useState<SortValue>(defaultSort)
  return { page, setPage, sort, setSort: (next: SortValue | undefined) => { setSort(next ?? defaultSort); setPage(1) }, pageSize: usePageSize() }
}

function AffiliateCustomers({ affiliateId }: { affiliateId: number }) {
  const grid = usePanelGrid({ predicate: "CreatedOn", reverse: true })
  const query = useQuery({
    queryKey: ["affiliate-customers", affiliateId, grid.page, grid.pageSize, grid.sort],
    queryFn: () => fetchGrid<AffiliateCustomer>(`/api/affiliates/${affiliateId}/customers/grid`, { page: grid.page, pageSize: grid.pageSize, sort: grid.sort }),
    placeholderData: keepPreviousData,
  })
  return (
    <Section title={t("Referred customers")} description={t("Accounts that opened the affiliate's link (the last link opened counts).")}>
      {query.error ? (
        <ErrorState error={query.error} />
      ) : (
        <DataTable
          caption={t("Referred customers")}
          rows={query.data?.items}
          isLoading={query.isLoading}
          getRowKey={(r) => r.id}
          page={grid.page}
          pageCount={query.data?.numberOfPages ?? 1}
          total={query.data?.totalRecord}
          onPageChange={grid.setPage}
          sort={grid.sort}
          onSortChange={grid.setSort}
          empty={<EmptyState title={t("No customers yet")} />}
          columns={[
            {
              key: "name",
              sortKey: "FullName",
              header: t("Customers"),
              cell: (r) => (
                <span className="grid">
                  <Link className="font-medium hover:underline" to={`/customers/${r.id}`}>
                    {r.fullName}
                  </Link>
                  <span className="text-muted-foreground">{r.email}</span>
                </span>
              ),
            },
            { key: "orders", header: t("Orders"), className: "text-right tabular-nums", cell: (r) => r.orderCount },
            {
              key: "assigned",
              sortKey: "AffiliateAssignedOn",
              header: t("Followed link"),
              cell: (r) => (r.affiliateAssignedOn ? <span title={formatDateTime(r.affiliateAssignedOn)}>{formatDate(r.affiliateAssignedOn)}</span> : "—"),
            },
          ]}
        />
      )}
    </Section>
  )
}

function AffiliateOrders({ affiliateId }: { affiliateId: number }) {
  const money = useMoney()
  const grid = usePanelGrid({ predicate: "CreatedOn", reverse: true })
  const query = useQuery({
    queryKey: ["affiliate-orders", affiliateId, grid.page, grid.pageSize, grid.sort],
    queryFn: () => fetchGrid<AffiliateOrder>(`/api/affiliates/${affiliateId}/orders/grid`, { page: grid.page, pageSize: grid.pageSize, sort: grid.sort }),
    placeholderData: keepPreviousData,
  })
  return (
    <Section title={t("Referred orders")} description={t("Orders of referred customers placed while the affiliate was active.")}>
      {query.error ? (
        <ErrorState error={query.error} />
      ) : (
        <DataTable
          caption={t("Referred orders")}
          rows={query.data?.items}
          isLoading={query.isLoading}
          getRowKey={(r) => r.id}
          page={grid.page}
          pageCount={query.data?.numberOfPages ?? 1}
          total={query.data?.totalRecord}
          onPageChange={grid.setPage}
          sort={grid.sort}
          onSortChange={grid.setSort}
          empty={<EmptyState title={t("No orders yet")} />}
          columns={[
            {
              key: "order",
              sortKey: "Id",
              header: t("Orders"),
              cell: (r) => (
                <span className="grid">
                  <Link className="font-medium hover:underline" to={`/orders/${r.id}`}>
                    #{r.id}
                  </Link>
                  <span className="text-muted-foreground">{r.customerName}</span>
                </span>
              ),
            },
            {
              key: "status",
              sortKey: "OrderStatus",
              header: t("Status"),
              cell: (r) => <StatusDot tone={ORDER_STATUS[r.orderStatus]?.tone ?? "grey"}>{ORDER_STATUS[r.orderStatus]?.label ?? r.orderStatus}</StatusDot>,
            },
            { key: "total", sortKey: "OrderTotal", header: t("Total amount"), className: "text-right tabular-nums", cell: (r) => money(r.orderTotal) },
            {
              key: "commission",
              header: t("Commission"),
              className: "text-right tabular-nums",
              cell: (r) =>
                r.commissionAmount === null || r.commissionStatus === null ? (
                  "—"
                ) : (
                  <span className="grid justify-items-end">
                    <span>{money(r.commissionAmount)}</span>
                    {r.adjustmentAmount ? (
                      <span className={r.adjustmentAmount < 0 ? "text-destructive" : undefined} title={r.adjustmentAmount < 0 ? t("Taken back after payout") : t("Added after payout")}>
                        {r.adjustmentAmount > 0 ? "+" : ""}
                        {money(r.adjustmentAmount)}
                      </span>
                    ) : null}
                    <StatusDot tone={COMMISSION_STATUS[r.commissionStatus]?.tone ?? "grey"}>{COMMISSION_STATUS[r.commissionStatus]?.label}</StatusDot>
                  </span>
                ),
            },
            { key: "created", sortKey: "CreatedOn", header: t("Order date"), cell: (r) => <span title={formatDateTime(r.createdOn)}>{formatDate(r.createdOn)}</span> },
          ]}
        />
      )}
    </Section>
  )
}
