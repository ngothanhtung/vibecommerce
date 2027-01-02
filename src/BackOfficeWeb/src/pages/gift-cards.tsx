import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { MailIcon, PlusIcon, SettingsIcon, SparklesIcon, Trash2Icon } from "lucide-react"
import { useState } from "react"
import { Link, useParams, useSearchParams } from "react-router"
import { toast } from "sonner"
import { api, fetchGrid } from "@/lib/api"
import { formatDate, formatDateTime, useMoney } from "@/lib/format"
import { t } from "@/lib/i18n"
import { ORDER_STATUS } from "@/lib/labels"
import { useUrlFilters, type FilterDef } from "@/lib/filters"
import { usePageSize } from "@/lib/ui-store"
import { DataTable, formatSort, parseSort } from "@/components/data-table"
import { EmptyState, ErrorState, Field, PageHeader, Section, SelectInput, SwitchField } from "@/components/common"
import { FilterBar, SearchInput } from "@/components/data-filter"
import { ConfirmAction } from "@/components/confirm"
import { DialogForm, DialogLoading, useRouteDialog } from "@/components/form-dialog"
import { DetailList, DetailRow, DetailSection } from "@/components/detail-section"
import { NumberInput } from "@/components/number-input"
import { StatusChip, StatusDot, type StatusTone } from "@/components/status"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Textarea } from "@/components/ui/textarea"
import { Can } from "@/lib/session"

/** GiftCardType: 0 = virtual (emailed), 1 = physical (shipped). */
type GiftCardType = 0 | 1

type GiftCardRow = {
  id: number
  type: GiftCardType
  code: string | null
  amount: number
  remainingAmount: number
  isActivated: boolean
  recipientName: string | null
  recipientEmail: string | null
  isRecipientNotified: boolean
  purchasedWithOrderId: number | null
  usageCount: number
  createdOn: string
}

type GiftCardUsage = {
  id: number
  orderId: number
  orderStatus: string | null
  customerName: string | null
  usedAmount: number
  createdOn: string
  returnedOn: string | null
}

type GiftCardDetail = {
  id: number
  type: GiftCardType
  code: string | null
  amount: number
  remainingAmount: number
  isActivated: boolean
  recipientName: string | null
  recipientEmail: string | null
  senderName: string | null
  senderEmail: string | null
  message: string | null
  isRecipientNotified: boolean
  purchasedWithOrderId: number | null
  purchasedWithOrderStatus: string | null
  purchasedByName: string | null
  purchasedProductName: string | null
  createdOn: string
  latestUpdatedOn: string
  usages: GiftCardUsage[]
}

type GiftCardForm = {
  type: GiftCardType
  amount: number | null
  isActivated: boolean
  code: string
  recipientName: string
  recipientEmail: string
  senderName: string
  senderEmail: string
  message: string
}

/** GiftCardSettings (app settings "GiftCards.*"). */
type GiftCardSettings = {
  showGiftCardBox: boolean
  allowCheckBalance: boolean
  /** OrderStatus value (30 PaymentReceived, 60 Shipped, 70 Complete) or 0 = by hand. */
  activationOrderStatus: number
  deactivateOnCancel: boolean
  notifyRecipientOnActivation: boolean
}

const TYPE_LABEL: Record<GiftCardType, string> = { 0: t("Virtual"), 1: t("Physical") }

/** Shown state of a card: usable, waiting for activation, or spent. */
function cardState(card: { isActivated: boolean; remainingAmount: number }): { tone: StatusTone; label: string } {
  if (!card.isActivated) return { tone: "grey", label: t("Not activated") }
  if (card.remainingAmount <= 0) return { tone: "amber", label: t("Used up") }
  return { tone: "green", label: t("Usable") }
}

const FILTERS: FilterDef[] = [
  {
    key: "status",
    field: "Statuses",
    label: t("Status"),
    type: "multi",
    options: [
      { value: "active", label: t("Usable") },
      { value: "inactive", label: t("Not activated") },
      { value: "used", label: t("Used up") },
    ],
  },
  {
    key: "type",
    field: "Types",
    label: t("Card type"),
    type: "multi",
    numeric: true,
    options: [
      { value: "0", label: TYPE_LABEL[0] },
      { value: "1", label: TYPE_LABEL[1] },
    ],
  },
  { key: "created", field: "Created", label: t("Created"), type: "date" },
]

/** "Sales > Gift cards" (nopCommerce-style): cards bought as gift card products or added by hand. */
export function GiftCardListPage() {
  const money = useMoney()
  const [params, setParams] = useSearchParams()
  const page = Number(params.get("page") ?? 1)
  const q = params.get("q") ?? ""
  const sort = parseSort(params.get("sort"), { predicate: "CreatedOn", reverse: true })
  const filters = useUrlFilters(FILTERS)
  const search = { Search: q || undefined, ...filters.search }
  const pageSize = usePageSize()

  const query = useQuery({
    queryKey: ["gift-cards", page, pageSize, search, sort],
    queryFn: () => fetchGrid<GiftCardRow>("/api/gift-cards/grid", { page, pageSize, search, sort }),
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
        title={t("Gift cards")}
        description={t("Each gift card product bought creates a card. Cards are activated (given a code) by the order status or by hand; shoppers enter the code at checkout to pay for an order and keep the rest for later.")}
        actions={
          <>
            <Button variant="outline" render={<Link to="/gift-cards/settings" />}>
              <SettingsIcon aria-hidden /> {t("Settings")}
            </Button>
            <Can permission="gift-cards.manage"><Button render={<Link to="/gift-cards/new" />}>
              <PlusIcon aria-hidden /> {t("Add card")}
            </Button></Can>
          </>
        }
      />
      <div className="mb-4">
        <FilterBar defs={FILTERS} filters={filters}>
          <SearchInput
            label={t("Search gift cards")}
            placeholder={t("Code, recipient, sender, order number…")}
            value={q}
            onChange={(value) => update({ q: value, page: 1 })}
          />
        </FilterBar>
      </div>
      {query.error ? (
        <ErrorState error={query.error} />
      ) : (
        <DataTable
          caption={t("Gift cards")}
          rows={query.data?.items}
          isLoading={query.isLoading}
          getRowKey={(r) => r.id}
          page={page}
          pageCount={query.data?.numberOfPages ?? 1}
          total={query.data?.totalRecord}
          onPageChange={(next) => update({ page: next })}
          sort={sort}
          onSortChange={(next) => update({ sort: formatSort(next), page: 1 })}
          rowHref={(r) => `/gift-cards/${r.id}`}
          empty={
            <EmptyState
              title={filtered ? t("No gift cards match the filters") : t("No gift cards yet")}
              description={filtered ? undefined : t("Turn on “Is gift card” in a product's Pricing section, or add cards by hand.")}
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
              key: "code",
              sortKey: "Code",
              header: t("Card code"),
              cell: (r) =>
                r.code ? (
                  <Link className="font-mono font-medium hover:underline" to={`/gift-cards/${r.id}`}>
                    {r.code}
                  </Link>
                ) : (
                  <Link className="text-muted-foreground hover:underline" to={`/gift-cards/${r.id}`}>
                    {t("No code yet")}
                  </Link>
                ),
            },
            { key: "type", sortKey: "Type", header: t("Type"), cell: (r) => TYPE_LABEL[r.type] },
            { key: "amount", sortKey: "Amount", header: t("Value"), className: "text-right tabular-nums", cell: (r) => money(r.amount) },
            { key: "remaining", sortKey: "RemainingAmount", header: t("Remaining"), className: "text-right tabular-nums", cell: (r) => money(r.remainingAmount) },
            {
              key: "status",
              sortKey: "IsActivated",
              header: t("Status"),
              cell: (r) => {
                const state = cardState(r)
                return <StatusDot tone={state.tone}>{state.label}</StatusDot>
              },
            },
            {
              key: "recipient",
              sortKey: "RecipientName",
              header: t("Recipient"),
              cell: (r) => (
                <span className="grid">
                  <span>{r.recipientName}</span>
                  {r.recipientEmail ? <span className="text-muted-foreground">{r.recipientEmail}</span> : null}
                </span>
              ),
            },
            {
              key: "order",
              sortKey: "PurchasedWithOrderId",
              header: t("Bought with"),
              cell: (r) =>
                r.purchasedWithOrderId ? (
                  <Link className="hover:underline" to={`/orders/${r.purchasedWithOrderId}`}>
                    #{r.purchasedWithOrderId}
                  </Link>
                ) : (
                  <span className="text-muted-foreground">{t("Added by hand")}</span>
                ),
            },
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

const EMPTY_FORM: GiftCardForm = {
  type: 0,
  amount: null,
  isActivated: true,
  code: "",
  recipientName: "",
  recipientEmail: "",
  senderName: "",
  senderEmail: "",
  message: "",
}

function toForm(card: GiftCardDetail): GiftCardForm {
  return {
    type: card.type,
    amount: card.amount,
    isActivated: card.isActivated,
    code: card.code ?? "",
    recipientName: card.recipientName ?? "",
    recipientEmail: card.recipientEmail ?? "",
    senderName: card.senderName ?? "",
    senderEmail: card.senderEmail ?? "",
    message: card.message ?? "",
  }
}

/** Route dialog "/gift-cards/new" and "/gift-cards/:id". */
export function GiftCardFormPage() {
  const { id } = useParams()
  const isNew = id === "new"
  const card = useQuery({ queryKey: ["gift-card", id], queryFn: () => api<GiftCardDetail>(`/api/gift-cards/${id}`), enabled: !isNew })
  if (isNew) return <GiftCardEditor />
  if (!card.data) return <DialogLoading title={t("Gift cards")} error={card.error} />
  // Keyed by the saved state, so the form starts over from the server's values after each save.
  return <GiftCardEditor key={card.data.latestUpdatedOn} card={card.data} />
}

function GiftCardEditor({ card }: { card?: GiftCardDetail }) {
  const money = useMoney()
  const { close } = useRouteDialog()
  const queryClient = useQueryClient()
  const [form, setForm] = useState<GiftCardForm>(card ? toForm(card) : EMPTY_FORM)
  const set = <K extends keyof GiftCardForm>(key: K, value: GiftCardForm[K]) => setForm((f) => ({ ...f, [key]: value }))
  const used = card ? card.amount - card.remainingAmount : 0

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["gift-cards"] })
    if (card) queryClient.invalidateQueries({ queryKey: ["gift-card", String(card.id)] })
  }
  const save = useMutation({
    mutationFn: () => (card ? api(`/api/gift-cards/${card.id}`, { method: "PUT", json: form }) : api("/api/gift-cards", { method: "POST", json: form })),
    onSuccess: () => {
      toast.success(card ? t("Gift card saved") : t("Gift card added"))
      refresh()
      close()
    },
  })
  const generate = useMutation({
    mutationFn: () => api<{ code: string }>("/api/gift-cards/generate-code", { method: "POST" }),
    onSuccess: (result) => set("code", result.code),
  })
  const notify = useMutation({
    mutationFn: () => api(`/api/gift-cards/${card?.id}/notify`, { method: "POST" }),
    onSuccess: () => {
      toast.success(t("Gift card sent to the recipient"))
      refresh()
    },
  })
  const remove = useMutation({
    mutationFn: () => api(`/api/gift-cards/${card?.id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success(t("Gift card deleted"))
      refresh()
      close()
    },
  })

  const state = card ? cardState(card) : null
  const dirty = card ? JSON.stringify(form) !== JSON.stringify(toForm(card)) : true

  return (
    <DialogForm
      title={card ? (card.code ? t("Gift card {0}", [card.code]) : t("Gift cards")) : t("Add gift card")}
      description={card ? t("Created {0} · updated {1}", [formatDateTime(card.createdOn), formatDateTime(card.latestUpdatedOn)]) : undefined}
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate()
      }}
      submitting={save.isPending}
      submitLabel={card ? t("Save") : t("Add card")}
      extra={
        card ? (
          <>
            <Button
              type="button"
              variant="outline"
              disabled={notify.isPending || dirty || !card.isActivated || !card.code || !card.recipientEmail}
              title={dirty ? t("Save your changes before sending") : undefined}
              onClick={() => notify.mutate()}
            >
              <MailIcon aria-hidden /> {card.isRecipientNotified ? t("Send to recipient again") : t("Send to recipient")}
            </Button>
            <ConfirmAction
              trigger={
                <Button type="button" variant="ghost" className="text-destructive hover:text-destructive" disabled={card.usages.length > 0}>
                  <Trash2Icon aria-hidden /> {t("Delete")}
                </Button>
              }
              title={t("Delete gift card?")}
              description={t("The code stops working. Cards used on orders cannot be deleted, only deactivated.")}
              confirmLabel={t("Delete")}
              onConfirm={() => remove.mutateAsync()}
            />
          </>
        ) : undefined
      }
    >
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="grid content-start gap-4">
          <Section title={t("Card")} actions={state ? <StatusChip tone={state.tone}>{state.label}</StatusChip> : undefined}>
            <Field label={t("Card type")} htmlFor="gc-type" hint={t("Virtual: the code is emailed to the recipient. Physical: the store ships a card with the order.")}>
              <SelectInput
                id="gc-type"
                className="w-full"
                value={form.type}
                onValueChange={(value) => set("type", Number(value) as GiftCardType)}
                options={[
                  { value: 0, label: TYPE_LABEL[0] },
                  { value: 1, label: TYPE_LABEL[1] },
                ]}
              />
            </Field>
            <Field
              label={t("Initial value")}
              htmlFor="gc-amount"
              required
              hint={card && used > 0 ? t("Orders have used {0}; the value cannot be lower than that.", [money(used)]) : undefined}
            >
              <NumberInput id="gc-amount" money min={0} value={form.amount} onValueChange={(value) => set("amount", value)} />
            </Field>
            {card ? (
              <Field label={t("Remaining amount")}>
                <p className="text-sm tabular-nums">{money((form.amount ?? 0) - used)}</p>
              </Field>
            ) : null}
            <SwitchField
              id="gc-activated"
              label={t("Activated")}
              description={t("Only activated cards can be used at checkout. Activating a card without a code generates one.")}
              checked={form.isActivated}
              onCheckedChange={(value) => set("isActivated", value)}
            />
            <Field label={t("Card code")} htmlFor="gc-code" hint={t("Shoppers enter this code at checkout. Not case-sensitive.")}>
              <InputGroup>
                <InputGroupInput
                  id="gc-code"
                  className="font-mono uppercase"
                  maxLength={64}
                  autoComplete="off"
                  value={form.code}
                  onChange={(e) => set("code", e.target.value.toUpperCase())}
                />
                <InputGroupAddon align="inline-end">
                  <InputGroupButton type="button" disabled={generate.isPending} onClick={() => generate.mutate()}>
                    <SparklesIcon aria-hidden /> {t("Generate")}
                  </InputGroupButton>
                </InputGroupAddon>
              </InputGroup>
            </Field>
          </Section>

          <Section title={t("Recipient and sender")} description={t("E-gift cards are emailed to the recipient with the message.")}>
            <Field label={t("Recipient's name")} htmlFor="gc-recipient-name">
              <Input id="gc-recipient-name" maxLength={450} value={form.recipientName} onChange={(e) => set("recipientName", e.target.value)} />
            </Field>
            <Field label={t("Recipient's email")} htmlFor="gc-recipient-email">
              <Input id="gc-recipient-email" type="email" maxLength={450} value={form.recipientEmail} onChange={(e) => set("recipientEmail", e.target.value)} />
            </Field>
            <Field label={t("Sender's name")} htmlFor="gc-sender-name">
              <Input id="gc-sender-name" maxLength={450} value={form.senderName} onChange={(e) => set("senderName", e.target.value)} />
            </Field>
            <Field label={t("Sender's email")} htmlFor="gc-sender-email">
              <Input id="gc-sender-email" type="email" maxLength={450} value={form.senderEmail} onChange={(e) => set("senderEmail", e.target.value)} />
            </Field>
            <Field label={t("Message")} htmlFor="gc-message">
              <Textarea id="gc-message" rows={3} maxLength={2000} value={form.message} onChange={(e) => set("message", e.target.value)} />
            </Field>
          </Section>
        </div>

        {card ? (
          <div className="grid content-start gap-4">
            <DetailSection title={t("Origin")}>
              <DetailList>
                <DetailRow label={t("Bought with")}>
                  {card.purchasedWithOrderId ? (
                    <span className="grid">
                      <Link to={`/orders/${card.purchasedWithOrderId}`} className="font-medium text-primary hover:underline">
                        #{card.purchasedWithOrderId}
                      </Link>
                      <span className="text-muted-foreground">
                        {[card.purchasedByName, card.purchasedWithOrderStatus ? (ORDER_STATUS[card.purchasedWithOrderStatus]?.label ?? card.purchasedWithOrderStatus) : null]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                  ) : (
                    t("Added by hand")
                  )}
                </DetailRow>
                <DetailRow label={t("Products")}>{card.purchasedProductName}</DetailRow>
                <DetailRow label={t("Sent to recipient")}>{card.isRecipientNotified ? t("Yes") : t("Not yet")}</DetailRow>
              </DetailList>
            </DetailSection>
            <DetailSection title={t("Usage history")} description={t("Orders paid with this card. Canceled or refunded orders give the amount back to the card.")}>
              {card.usages.length ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("Orders")}</TableHead>
                      <TableHead>{t("Date")}</TableHead>
                      <TableHead className="text-right">{t("Amount")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {card.usages.map((u) => (
                      <TableRow key={u.id}>
                        <TableCell>
                          <span className="grid">
                            <Link to={`/orders/${u.orderId}`} className="font-medium hover:underline">
                              #{u.orderId}
                            </Link>
                            <span className="text-muted-foreground">{u.customerName}</span>
                          </span>
                        </TableCell>
                        <TableCell>{formatDateTime(u.createdOn)}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          <span className="grid">
                            <span className={u.returnedOn ? "line-through text-muted-foreground" : undefined}>-{money(u.usedAmount)}</span>
                            {u.returnedOn ? <span className="text-xs text-muted-foreground">{t("Given back {0}", [formatDate(u.returnedOn)])}</span> : null}
                          </span>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <p className="px-4 py-3 text-sm text-muted-foreground">{t("The card has not been used on any order.")}</p>
              )}
            </DetailSection>
          </div>
        ) : null}
      </div>
    </DialogForm>
  )
}

const ACTIVATION_STATUSES: { value: number; label: string }[] = [
  { value: 0, label: t("Never (activate by hand)") },
  { value: 30, label: ORDER_STATUS.PaymentReceived.label },
  { value: 60, label: ORDER_STATUS.Shipped.label },
  { value: 70, label: ORDER_STATUS.Complete.label },
]

/** Route dialog "/gift-cards/settings". */
export function GiftCardSettingsPage() {
  const settings = useQuery({ queryKey: ["gift-card-settings"], queryFn: () => api<GiftCardSettings>("/api/gift-cards/settings") })
  if (!settings.data) return <DialogLoading title={t("Gift card settings")} error={settings.error} />
  return <GiftCardSettingsForm settings={settings.data} />
}

function GiftCardSettingsForm({ settings }: { settings: GiftCardSettings }) {
  const { close } = useRouteDialog()
  const queryClient = useQueryClient()
  const [form, setForm] = useState(settings)
  const set = <K extends keyof GiftCardSettings>(key: K, value: GiftCardSettings[K]) => setForm((f) => ({ ...f, [key]: value }))
  const save = useMutation({
    mutationFn: () => api("/api/gift-cards/settings", { method: "PUT", json: form }),
    onSuccess: () => {
      toast.success(t("Gift card settings saved"))
      queryClient.invalidateQueries({ queryKey: ["gift-card-settings"] })
      close()
    },
  })

  return (
    <DialogForm
      title={t("Gift card settings")}
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate()
      }}
      submitting={save.isPending}
      submitLabel={t("Save settings")}
    >
      <div className="grid gap-4">
        <Section title={t("Activating sold cards")}>
          <Field
            label={t("Activate when the order is")}
            htmlFor="gc-activation"
            hint={t("The order's cards are activated (and given a code) when the order reaches this status or a later one.")}
          >
            <SelectInput
              id="gc-activation"
              className="w-full"
              value={form.activationOrderStatus}
              onValueChange={(value) => set("activationOrderStatus", Number(value))}
              options={ACTIVATION_STATUSES}
            />
          </Field>
          <SwitchField
            id="gc-notify"
            label={t("Email the recipient")}
            description={t("When an e-gift card is activated automatically, email its code to the recipient.")}
            checked={form.notifyRecipientOnActivation}
            onCheckedChange={(value) => set("notifyRecipientOnActivation", value)}
          />
          <SwitchField
            id="gc-deactivate"
            label={t("Deactivate on cancel")}
            description={t("When the order that bought cards is canceled or refunded, its cards are deactivated.")}
            checked={form.deactivateOnCancel}
            onCheckedChange={(value) => set("deactivateOnCancel", value)}
          />
        </Section>
        <Section title={t("Store")}>
          <SwitchField
            id="gc-box"
            label={t("Accept gift card codes at checkout")}
            description={t("Off: shoppers cannot use gift cards.")}
            checked={form.showGiftCardBox}
            onCheckedChange={(value) => set("showGiftCardBox", value)}
          />
          <SwitchField
            id="gc-balance"
            label={t("Let shoppers check balances")}
            description={t("A balance lookup page, with a limited number of attempts per IP address against code guessing.")}
            checked={form.allowCheckBalance}
            onCheckedChange={(value) => set("allowCheckBalance", value)}
          />
        </Section>
      </div>
    </DialogForm>
  )
}

/** OrderPurchasedGiftCardVm: a card an order bought. */
export type OrderPurchasedGiftCard = {
  id: number
  type: GiftCardType
  code: string | null
  amount: number
  remainingAmount: number
  isActivated: boolean
  recipientName: string | null
  recipientEmail: string | null
  isRecipientNotified: boolean
}

/** Gift cards an order bought (order detail); hidden when there are none. */
export function OrderGiftCards({ cards }: { cards: OrderPurchasedGiftCard[] }) {
  const money = useMoney()
  if (!cards?.length) return null
  return (
    <DetailSection title={t("Gift cards sold")}>
      <DetailList>
        {cards.map((card) => {
          const state = cardState(card)
          return (
            <DetailRow
              key={card.id}
              label={
                <Link to={`/gift-cards/${card.id}`} className="font-mono text-foreground hover:underline">
                  {card.code ?? t("No code yet")}
                </Link>
              }
              hint={`${TYPE_LABEL[card.type]} · ${money(card.amount)}`}
            >
              <span className="grid gap-1">
                <StatusDot tone={state.tone}>{state.label}</StatusDot>
                <span className="text-muted-foreground">
                  {[card.recipientName, card.recipientEmail].filter(Boolean).join(" · ")}
                  {card.isRecipientNotified ? ` · ${t("emailed")}` : ""}
                </span>
              </span>
            </DetailRow>
          )
        })}
      </DetailList>
    </DetailSection>
  )
}
