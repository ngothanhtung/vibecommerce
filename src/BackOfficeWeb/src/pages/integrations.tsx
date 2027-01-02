import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { AlertTriangleIcon, CheckIcon, CopyIcon, KeyRoundIcon, PencilIcon, PlusIcon, RefreshCwIcon, SendIcon, Trash2Icon } from "lucide-react"
import { useEffect, useState, type FormEvent, type ReactNode } from "react"
import { Link, useNavigate, useParams } from "react-router"
import { toast } from "sonner"
import { CheckboxField, EmptyState, ErrorState, Field, PageHeader, Section, SelectInput, SwitchField } from "@/components/common"
import { ConfirmAction } from "@/components/confirm"
import { DataTable } from "@/components/data-table"
import { DateTimePicker } from "@/components/date-picker"
import { DetailList, DetailRow, DetailSection } from "@/components/detail-section"
import { DialogForm, DialogLoading, DialogView, useRouteDialog } from "@/components/form-dialog"
import { StatusChip, StatusDot, type StatusTone } from "@/components/status"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"
import { api, fetchGrid } from "@/lib/api"
import { formatDateTime, timeAgo } from "@/lib/format"
import { t } from "@/lib/i18n"
import { usePageSize } from "@/lib/ui-store"

/* Other software: API keys it calls the admin API with (api/api-keys) and webhooks that tell it about events (api/webhooks). */

/** A secret shown this once, with a copy button. */
function SecretField({ id, label, value, hint }: { id: string; label: string; value: string; hint?: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    await navigator.clipboard.writeText(value)
    setCopied(true)
    toast.success(t("Copied"))
    setTimeout(() => setCopied(false), 1500)
  }
  return (
    <Field label={label} htmlFor={id} hint={hint}>
      <InputGroup>
        <InputGroupInput id={id} className="font-mono" readOnly value={value} onFocus={(event) => event.target.select()} />
        <InputGroupAddon align="inline-end">
          <InputGroupButton type="button" aria-label={t("Copy")} onClick={copy}>
            {copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </Field>
  )
}

function OnceNotice({ children }: { children: ReactNode }) {
  return (
    <Alert>
      <AlertTriangleIcon aria-hidden />
      <AlertTitle>{t("Shown only once")}</AlertTitle>
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  )
}

const Code = ({ children }: { children: string }) => <pre className="overflow-x-auto rounded-md border bg-muted/40 p-3 font-mono text-xs leading-5">{children}</pre>

/* ---------- API keys ---------- */

type ApiKey = {
  id: number
  name: string
  start: string
  permissions: string[]
  owner: string
  createdOn: string
  expiresOn: string | null
  lastUsedOn: string | null
  lastUsedIp: string | null
  isUsable: boolean
  canEdit: boolean
}
type PermissionGroup = { name: string; permissions: { name: string; label: string }[] }

const KEYS = ["api-keys"]
const useApiKeys = () => useQuery({ queryKey: KEYS, queryFn: () => api<ApiKey[]>("/api/api-keys") })

export function ApiKeyListPage() {
  const queryClient = useQueryClient()
  const keys = useApiKeys()
  const remove = useMutation({
    mutationFn: (key: ApiKey) => api(`/api/api-keys/${key.id}`, { method: "DELETE" }),
    onSuccess: (_, key) => {
      toast.success(t("Key {0} deleted", [key.name]))
      queryClient.invalidateQueries({ queryKey: KEYS })
    },
  })

  return (
    <>
      <PageHeader
        title={t("API keys")}
        description={t("Let other software (accounting, ERP…) call the admin API. A key acts for the person who made it, within the permissions given to it.")}
        actions={
          <Button render={<Link to="/api-keys/new" />}>
            <PlusIcon aria-hidden /> {t("Create key")}
          </Button>
        }
      />
      {keys.error ? (
        <ErrorState error={keys.error} />
      ) : (
        <DataTable
          caption={t("API keys")}
          rows={keys.data}
          isLoading={keys.isLoading}
          getRowKey={(key) => key.id}
          rowHref={(key) => (key.canEdit ? `/api-keys/${key.id}` : undefined)}
          empty={<EmptyState title={t("No API keys yet")} description={t("Make one key per software, with only the permissions it needs.")} />}
          columns={[
            {
              key: "name",
              header: t("Name"),
              sortValue: (key) => key.name,
              cell: (key) => (
                <div className="grid">
                  {key.canEdit ? (
                    <Link to={`/api-keys/${key.id}`} className="font-medium hover:underline">
                      {key.name}
                    </Link>
                  ) : (
                    <span className="font-medium">{key.name}</span>
                  )}
                  <span className="font-mono text-xs text-muted-foreground">{key.start}…</span>
                </div>
              ),
            },
            { key: "permissions", header: t("Permissions"), sortValue: (key) => key.permissions.length, cell: (key) => t("{0} permissions", [key.permissions.length]) },
            { key: "owner", header: t("Created by"), sortValue: (key) => key.owner, cell: (key) => key.owner },
            {
              key: "used",
              header: t("Last used"),
              sortValue: (key) => key.lastUsedOn ?? "",
              cell: (key) =>
                key.lastUsedOn ? (
                  <span title={`${formatDateTime(key.lastUsedOn)}${key.lastUsedIp ? ` · ${key.lastUsedIp}` : ""}`}>{timeAgo(key.lastUsedOn)}</span>
                ) : (
                  <span className="text-muted-foreground">{t("Never used")}</span>
                ),
            },
            {
              key: "expires",
              header: t("Expired"),
              sortValue: (key) => key.expiresOn ?? "9",
              cell: (key) => (key.expiresOn ? formatDateTime(key.expiresOn) : <span className="text-muted-foreground">{t("No end")}</span>),
            },
            {
              key: "status",
              header: t("Status"),
              sortValue: (key) => Number(key.isUsable),
              // Off although it has not expired: the account of the person who made it is disabled.
              cell: (key) => (
                <StatusDot tone={key.isUsable ? "green" : "grey"}>
                  {key.isUsable ? t("In use") : key.expiresOn && new Date(key.expiresOn) <= new Date() ? t("Expired") : t("Its creator is disabled")}
                </StatusDot>
              ),
            },
            {
              key: "actions",
              header: <span className="sr-only">{t("Actions")}</span>,
              className: "w-20 text-right",
              cell: (key) => (
                <ConfirmAction
                  trigger={
                    <Button variant="ghost" size="icon-sm" aria-label={t("Delete {0}", [key.name])} className="text-destructive hover:text-destructive">
                      <Trash2Icon />
                    </Button>
                  }
                  title={t("Delete key {0}?", [key.name])}
                  description={t("Software using this key is refused at once.")}
                  confirmLabel={t("Delete key")}
                  onConfirm={() => remove.mutateAsync(key)}
                />
              ),
            },
          ]}
        />
      )}
    </>
  )
}

export function ApiKeyFormPage() {
  const { id } = useParams()
  const isNew = id === "new"
  const { close } = useRouteDialog()
  const queryClient = useQueryClient()
  const keys = useApiKeys()
  const catalog = useQuery({ queryKey: ["api-key-permissions"], queryFn: () => api<PermissionGroup[]>("/api/api-keys/permissions") })
  const saved = keys.data?.find((key) => String(key.id) === id)
  const [form, setForm] = useState<{ name: string; permissions: string[]; expiresOn: string | null }>({ name: "", permissions: [], expiresOn: null })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [secret, setSecret] = useState<string | null>(null)

  const savedId = saved?.id
  useEffect(() => {
    // Only when the key is first there: a refetch must not undo what is being typed.
    if (saved) setForm({ name: saved.name, permissions: saved.permissions, expiresOn: saved.expiresOn })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedId])

  const granted = new Set(form.permissions)
  const toggle = (name: string, checked: boolean) =>
    setForm((f) => {
      const next = new Set(f.permissions)
      if (checked) {
        next.add(name)
        // Managing an area includes seeing it.
        if (name.endsWith(".manage")) next.delete(name.slice(0, -7) + ".view")
      } else next.delete(name)
      return { ...f, permissions: [...next] }
    })

  const save = useMutation({
    mutationFn: () => api<{ key: string } | undefined>(isNew ? "/api/api-keys" : `/api/api-keys/${id}`, { method: isNew ? "POST" : "PUT", json: form }),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: KEYS })
      if (isNew) setSecret(created!.key)
      else {
        toast.success(t("Key {0} saved", [form.name]))
        close()
      }
    },
    onError: (error) => setErrors({ form: error.message }),
    meta: { silent: true },
  })

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const next: Record<string, string> = {}
    if (!form.name.trim()) next.name = t("Enter a name for the key.")
    if (!form.permissions.length) next.form = t("Pick at least one permission for the key.")
    setErrors(next)
    if (!Object.keys(next).length) save.mutate()
  }

  if (secret)
    return (
      <DialogView title={t("Key {0} is ready", [form.name])}>
        <div className="grid gap-4">
          <OnceNotice>{t("Copy the key and keep it somewhere safe now. The store only keeps its fingerprint, so it cannot be shown again; if you lose it, delete it and make a new one.")}</OnceNotice>
          <Section title={t("API keys")}>
            <SecretField id="key" label={t("Key")} value={secret} />
          </Section>
          <Section title={t("How to call")} description={t("Send the key in the Authorization header of every request. For example, read the 20 newest orders:")}>
            <Code>{`curl -X POST ${window.location.origin}/api/orders/grid \\
  -H "Authorization: Bearer ${secret}" \\
  -H "Content-Type: application/json" \\
  -d '{"pagination":{"start":0,"number":20},"search":{},"sort":{}}'`}</Code>
          </Section>
        </div>
      </DialogView>
    )

  const title = isNew ? t("Create API key") : t("Edit API key")
  if (catalog.error || keys.error || (!isNew && keys.data && !saved)) return <DialogLoading title={title} error={catalog.error ?? keys.error ?? new Error(t("Key not found."))} />
  if (!catalog.data || (!isNew && !saved)) return <DialogLoading title={title} />

  return (
    <DialogForm title={title} onSubmit={submit} submitting={save.isPending} submitLabel={isNew ? t("Create key") : t("Save changes")}>
      <div className="grid gap-4">
        {errors.form ? (
          <Alert variant="destructive">
            <AlertTriangleIcon aria-hidden />
            <AlertDescription>{errors.form}</AlertDescription>
          </Alert>
        ) : null}
        <Section title={t("Key details")}>
          <Field label={t("Name")} htmlFor="name" required error={errors.name} hint={t("The software that will use the key, for example MISA.")}>
            <Input id="name" value={form.name} maxLength={200} aria-invalid={!!errors.name} onChange={(event) => setForm((f) => ({ ...f, name: event.target.value }))} />
          </Field>
          <Field label={t("Expired")} htmlFor="expires" hint={t("Leave empty if the key does not expire.")}>
            <DateTimePicker id="expires" value={form.expiresOn} defaultTime="23:59" onChange={(value) => setForm((f) => ({ ...f, expiresOn: value }))} />
          </Field>
        </Section>
        <Section title={t("Key permissions")} description={t("Only permissions you hold; when you lose one, the key loses it too. Staff, system settings and the keys themselves are not open to API keys.")}>
          {catalog.data.map((group) => (
            <div key={group.name} className="grid gap-2">
              <h3 className="text-sm font-medium">{t(group.name)}</h3>
              {group.permissions.map((permission) => {
                const implied = permission.name.endsWith(".view") && granted.has(permission.name.slice(0, -5) + ".manage")
                return (
                  <CheckboxField
                    key={permission.name}
                    label={t(permission.label)}
                    checked={implied || granted.has(permission.name)}
                    disabled={implied}
                    onCheckedChange={(checked) => toggle(permission.name, checked)}
                  />
                )
              })}
            </div>
          ))}
        </Section>
      </div>
    </DialogForm>
  )
}

/* ---------- Webhooks ---------- */

type Webhook = {
  id: number
  name: string
  url: string
  events: string[]
  isActive: boolean
  createdOn: string
  lastStatus: number | null
  lastDeliveryOn: string | null
  failedCount: number
}
type Delivery = {
  id: number
  eventId: string
  event: string
  status: number
  attempts: number
  createdOn: string
  lastAttemptOn: string | null
  nextAttemptOn: string | null
  responseStatus: number | null
  error: string | null
}

const EVENT_LABEL: Record<string, string> = {
  "order.created": t("New order"),
  "order.updated": t("Order changed status or was edited"),
  "order.refunded": t("Order refunded"),
  "shipment.created": t("Shipment created"),
  "shipment.updated": t("Shipment changed status"),
  "customer.registered": t("Customer registered"),
  "stock.low": t("Product running low"),
  ping: t("Send a test"),
}
const eventLabel = (name: string) => EVENT_LABEL[name] ?? name

const DELIVERY_STATUS: Record<number, { label: string; tone: StatusTone }> = {
  10: { label: t("Waiting to be sent"), tone: "amber" },
  20: { label: t("Received"), tone: "green" },
  30: { label: t("Not delivered"), tone: "red" },
}
const deliveryStatus = (status: number) => DELIVERY_STATUS[status] ?? { label: String(status), tone: "grey" as const }

const HOOKS = ["webhooks"]

/** Says how a delivery sent just now went. */
function toastDelivery(delivery: Delivery) {
  if (delivery.status === 20) toast.success(t("The receiver answered HTTP {0}", [delivery.responseStatus]))
  else if (delivery.attempts === 0) toast.info(t("Sending, see the list for the result."))
  else toast.error(delivery.responseStatus ? t("The receiver answered HTTP {0}", [delivery.responseStatus]) : t("Not delivered"), { description: delivery.error ?? undefined })
}

export function WebhookListPage() {
  const hooks = useQuery({ queryKey: HOOKS, queryFn: () => api<Webhook[]>("/api/webhooks") })
  return (
    <>
      <PageHeader
        title="Webhook"
        description={t("Tell other software as soon as there is an order, a shipment, a new customer… with a signed POST request. If the receiver does not answer, the store tries again several times over about two days.")}
        actions={
          <Button render={<Link to="/webhooks/new" />}>
            <PlusIcon aria-hidden /> {t("Add webhook")}
          </Button>
        }
      />
      {hooks.error ? (
        <ErrorState error={hooks.error} />
      ) : (
        <DataTable
          caption="Webhook"
          rows={hooks.data}
          isLoading={hooks.isLoading}
          getRowKey={(hook) => hook.id}
          rowHref={(hook) => `/webhooks/${hook.id}`}
          empty={<EmptyState title={t("No webhooks yet")} description={t("Add the address of the software to notify.")} />}
          columns={[
            {
              key: "name",
              header: t("Name"),
              sortValue: (hook) => hook.name,
              cell: (hook) => (
                <div className="grid max-w-96">
                  <Link to={`/webhooks/${hook.id}`} className="font-medium hover:underline">
                    {hook.name}
                  </Link>
                  <span className="truncate text-xs text-muted-foreground">{hook.url}</span>
                </div>
              ),
            },
            { key: "events", header: t("Events"), sortValue: (hook) => hook.events.length, cell: (hook) => <span title={hook.events.map(eventLabel).join("\n")}>{t("{0} events", [hook.events.length])}</span> },
            {
              key: "last",
              header: t("Last delivery"),
              sortValue: (hook) => hook.lastDeliveryOn ?? "",
              cell: (hook) =>
                hook.lastStatus === null ? (
                  <span className="text-muted-foreground">{t("Nothing sent")}</span>
                ) : (
                  <span className="flex flex-wrap items-center gap-x-3">
                    <StatusDot tone={deliveryStatus(hook.lastStatus).tone}>{deliveryStatus(hook.lastStatus).label}</StatusDot>
                    <span className="text-muted-foreground">{timeAgo(hook.lastDeliveryOn!)}</span>
                  </span>
                ),
            },
            { key: "failed", header: t("Not delivered"), className: "tabular-nums", sortValue: (hook) => hook.failedCount, cell: (hook) => hook.failedCount },
            { key: "status", header: t("Status"), sortValue: (hook) => Number(hook.isActive), cell: (hook) => <StatusDot tone={hook.isActive ? "green" : "grey"}>{hook.isActive ? t("Enabled") : t("Not enabled")}</StatusDot> },
          ]}
        />
      )}
    </>
  )
}

/** The signing secret of a new webhook, or of one that got a new secret. */
function SecretView({ secret }: { secret: string }) {
  return (
    <div className="grid gap-4">
      <OnceNotice>{t("Copy the signing secret to the receiving software now: the store does not show it again. If you lose it, make a new one.")}</OnceNotice>
      <Section title={t("Signing secret")} description={t("Every request has the header X-Vibe-Signature: t=<time>,v1=<signature>. The signature is the HMAC-SHA256 (hex) of \"<time>.<body>\" with the signing secret.")}>
        <SecretField id="secret" label={t("Signing secret")} value={secret} />
        <Code>{`// Node.js
const [time, signature] = header.split(",").map((part) => part.split("=")[1])
const expected = crypto.createHmac("sha256", secret).update(time + "." + body).digest("hex")
const valid = crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))
  && Math.abs(Date.now() / 1000 - time) < 300`}</Code>
      </Section>
    </div>
  )
}

export function WebhookFormPage() {
  const { id } = useParams()
  const isNew = !id
  const { close } = useRouteDialog()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const events = useQuery({ queryKey: ["webhook-events"], queryFn: () => api<string[]>("/api/webhooks/events"), staleTime: Infinity })
  const detail = useQuery({ queryKey: [...HOOKS, id], queryFn: () => api<Webhook>(`/api/webhooks/${id}`), enabled: !isNew })
  const [form, setForm] = useState<{ name: string; url: string; events: string[]; isActive: boolean }>({ name: "", url: "", events: [], isActive: true })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [created, setCreated] = useState<{ id: number; secret: string } | null>(null)

  const savedId = detail.data?.id
  useEffect(() => {
    // Only when the webhook is first there: a refetch must not undo what is being typed.
    if (detail.data) setForm({ name: detail.data.name, url: detail.data.url, events: detail.data.events, isActive: detail.data.isActive })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedId])

  const save = useMutation({
    mutationFn: () => api<{ id: number; secret: string } | undefined>(isNew ? "/api/webhooks" : `/api/webhooks/${id}`, { method: isNew ? "POST" : "PUT", json: form }),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: HOOKS })
      if (isNew) setCreated(result!)
      else {
        toast.success(t("Webhook {0} saved", [form.name]))
        close()
      }
    },
    onError: (error) => setErrors({ form: error.message }),
    meta: { silent: true },
  })

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const next: Record<string, string> = {}
    if (!form.name.trim()) next.name = t("Enter a name for the webhook.")
    if (!/^https?:\/\/./i.test(form.url.trim())) next.url = t("The receiving address must be a full http(s) address.")
    if (!form.events.length) next.events = t("Pick at least one event.")
    setErrors(next)
    if (!Object.keys(next).length) save.mutate()
  }

  if (created)
    return (
      <DialogView
        title={t("Webhook {0} added", [form.name])}
        actions={
          <Button type="button" onClick={() => navigate(`/webhooks/${created.id}`, { replace: true })}>
            {t("Open the webhook to send a test")}
          </Button>
        }
      >
        <SecretView secret={created.secret} />
      </DialogView>
    )

  const title = isNew ? t("Add webhook") : t("Edit webhook")
  if (!events.data || (!isNew && !detail.data)) return <DialogLoading title={title} error={events.error ?? detail.error} />
  return (
    <DialogForm title={title} onSubmit={submit} submitting={save.isPending} submitLabel={isNew ? t("Add webhook") : t("Save changes")}>
      <div className="grid gap-4">
        {errors.form ? (
          <Alert variant="destructive">
            <AlertTriangleIcon aria-hidden />
            <AlertDescription>{errors.form}</AlertDescription>
          </Alert>
        ) : null}
        <Section title={t("Receiver")}>
          <Field label={t("Name")} htmlFor="name" required error={errors.name}>
            <Input id="name" value={form.name} maxLength={200} aria-invalid={!!errors.name} onChange={(event) => setForm((f) => ({ ...f, name: event.target.value }))} />
          </Field>
          <Field label={t("Receiving address")} htmlFor="url" required error={errors.url} hint={t("The store sends a POST with a JSON body to this address. Use https where you can.")}>
            <Input id="url" inputMode="url" placeholder="https://erp.example.com/vibecommerce" value={form.url} maxLength={2048} aria-invalid={!!errors.url} onChange={(event) => setForm((f) => ({ ...f, url: event.target.value }))} />
          </Field>
          <SwitchField
            id="active"
            label={t("Enabled")}
            description={t("While off, new events are not recorded; those already waiting are sent once it is on again.")}
            checked={form.isActive}
            onCheckedChange={(checked) => setForm((f) => ({ ...f, isActive: checked }))}
          />
        </Section>
        <Section title={t("Events")} description={t("Orders and customers include names, phone numbers and addresses: only send them to software you trust.")}>
          {errors.events ? <p className="text-sm text-destructive">{errors.events}</p> : null}
          {events.data.map((name) => (
            <CheckboxField
              key={name}
              label={
                <span className="flex flex-wrap items-baseline gap-x-2">
                  {eventLabel(name)} <span className="font-mono text-xs text-muted-foreground">{name}</span>
                </span>
              }
              checked={form.events.includes(name)}
              onCheckedChange={(checked) => setForm((f) => ({ ...f, events: checked ? [...f.events, name] : f.events.filter((x) => x !== name) }))}
            />
          ))}
        </Section>
      </div>
    </DialogForm>
  )
}

export function WebhookDetailPage() {
  const { id } = useParams()
  const { close } = useRouteDialog()
  const queryClient = useQueryClient()
  const [secret, setSecret] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState("")
  const pageSize = usePageSize()
  const detail = useQuery({ queryKey: [...HOOKS, id], queryFn: () => api<Webhook>(`/api/webhooks/${id}`) })
  const deliveries = useQuery({
    queryKey: [...HOOKS, id, "deliveries", page, pageSize, status],
    queryFn: () =>
      fetchGrid<Delivery>(`/api/webhooks/${id}/deliveries/grid`, { page, pageSize, search: { Status: status ? [Number(status)] : undefined }, sort: { predicate: "Id", reverse: true } }),
    placeholderData: keepPreviousData,
    // One is on its way: show the answer without a reload.
    refetchInterval: (query) => (query.state.data?.items.some((x) => x.status === 10) ? 5000 : false),
  })
  const refresh = () => queryClient.invalidateQueries({ queryKey: HOOKS })

  const test = useMutation({
    mutationFn: () => api<Delivery>(`/api/webhooks/${id}/test`, { method: "POST" }),
    onSuccess: (delivery) => {
      toastDelivery(delivery)
      refresh()
    },
  })

  if (!detail.data) return <DialogLoading title="Webhook" error={detail.error} />
  const hook = detail.data

  return (
    <DialogView
      title={hook.name}
      description={hook.url}
      actions={
        <>
          <Button type="button" disabled={test.isPending} onClick={() => test.mutate()}>
            <SendIcon aria-hidden /> {test.isPending ? t("Sending…") : t("Send a test")}
          </Button>
          <Button variant="outline" render={<Link to="edit" />}>
            <PencilIcon aria-hidden /> {t("Edit")}
          </Button>
          <ConfirmAction
            trigger={
              <Button type="button" variant="outline">
                <KeyRoundIcon aria-hidden /> {t("New signing secret")}
              </Button>
            }
            title={t("Make a new signing secret?")}
            description={t("The old one is no longer used at once: the receiving software refuses requests until you enter the new one there.")}
            confirmLabel={t("New signing secret")}
            onConfirm={async () => setSecret((await api<{ secret: string }>(`/api/webhooks/${id}/secret`, { method: "POST" })).secret)}
          />
          <ConfirmAction
            trigger={
              <Button type="button" variant="ghost" className="text-destructive hover:text-destructive">
                <Trash2Icon aria-hidden /> {t("Delete")}
              </Button>
            }
            title={t("Delete webhook {0}?", [hook.name])}
            description={t("The store stops telling this software, and the delivery history is deleted too.")}
            confirmLabel={t("Delete webhook")}
            onConfirm={async () => {
              await api(`/api/webhooks/${id}`, { method: "DELETE" })
              toast.success(t("Webhook {0} deleted", [hook.name]))
              close()
              queryClient.invalidateQueries({ queryKey: HOOKS, exact: true })
            }}
          />
        </>
      }
    >
      <div className="grid gap-4">
        {secret ? <SecretView secret={secret} /> : null}
        <DetailSection title={t("Information")} actions={<StatusChip tone={hook.isActive ? "green" : "grey"}>{hook.isActive ? t("Enabled") : t("Not enabled")}</StatusChip>}>
          <DetailList>
            <DetailRow label={t("Receiving address")}>
              <span className="break-all">{hook.url}</span>
            </DetailRow>
            <DetailRow label={t("Events")}>
              <ul className="grid gap-1">
                {hook.events.map((name) => (
                  <li key={name}>{eventLabel(name)}</li>
                ))}
              </ul>
            </DetailRow>
          </DetailList>
        </DetailSection>
        <Section
          title={t("Deliveries")}
          description={t("Kept for 30 days. Click a row to see what was sent.")}
          actions={
            <SelectInput
              value={status}
              onValueChange={(value) => {
                setStatus(value)
                setPage(1)
              }}
              clearLabel={t("Every status")}
              aria-label={t("Status")}
              options={Object.entries(DELIVERY_STATUS).map(([value, x]) => ({ value, label: x.label }))}
            />
          }
        >
          {deliveries.error ? (
            <ErrorState error={deliveries.error} />
          ) : (
            <DataTable
              caption={t("Deliveries")}
              rows={deliveries.data?.items}
              isLoading={deliveries.isLoading}
              getRowKey={(x) => x.id}
              rowHref={(x) => `/webhooks/${id}/deliveries/${x.id}`}
              page={page}
              pageCount={deliveries.data?.numberOfPages ?? 1}
              total={deliveries.data?.totalRecord}
              onPageChange={setPage}
              empty={<EmptyState title={t("Nothing sent yet")} description={t("Press \"Send a test\" to check the receiving software.")} />}
              columns={[
                {
                  key: "event",
                  header: t("Events"),
                  cell: (x) => (
                    <Link to={`deliveries/${x.id}`} className="font-medium hover:underline">
                      {eventLabel(x.event)}
                    </Link>
                  ),
                },
                { key: "status", header: t("Status"), cell: (x) => <StatusDot tone={deliveryStatus(x.status).tone}>{deliveryStatus(x.status).label}</StatusDot> },
                { key: "answer", header: t("Reply"), cell: (x) => (x.responseStatus ? `HTTP ${x.responseStatus}` : <span className="text-muted-foreground">—</span>) },
                { key: "attempts", header: t("Attempts"), className: "tabular-nums", cell: (x) => x.attempts },
                { key: "time", header: t("Time"), className: "whitespace-nowrap text-muted-foreground", cell: (x) => formatDateTime(x.createdOn) },
              ]}
            />
          )}
        </Section>
      </div>
    </DialogView>
  )
}

export function WebhookDeliveryPage() {
  const { id, deliveryId } = useParams()
  const queryClient = useQueryClient()
  const detail = useQuery({ queryKey: [...HOOKS, id, "delivery", deliveryId], queryFn: () => api<{ delivery: Delivery; payload: string }>(`/api/webhooks/${id}/deliveries/${deliveryId}`) })
  const resend = useMutation({
    mutationFn: () => api<Delivery>(`/api/webhooks/${id}/deliveries/${deliveryId}/resend`, { method: "POST" }),
    onSuccess: (delivery) => {
      toastDelivery(delivery)
      queryClient.invalidateQueries({ queryKey: HOOKS })
    },
  })
  if (!detail.data) return <DialogLoading title={t("Delivery")} error={detail.error} />
  const { delivery, payload } = detail.data
  return (
    <DialogView
      title={eventLabel(delivery.event)}
      description={formatDateTime(delivery.createdOn)}
      actions={
        <Button type="button" disabled={resend.isPending} onClick={() => resend.mutate()}>
          <RefreshCwIcon aria-hidden /> {resend.isPending ? t("Sending…") : t("Send again")}
        </Button>
      }
    >
      <div className="grid gap-4">
        <DetailSection title={t("Result")} actions={<StatusChip tone={deliveryStatus(delivery.status).tone}>{deliveryStatus(delivery.status).label}</StatusChip>}>
          <DetailList>
            <DetailRow label={t("Events")}>
              <span className="font-mono">{delivery.event}</span>
            </DetailRow>
            <DetailRow label={t("Event id")} hint={t("Stays the same when sent again: the receiver uses it to skip events it already handled.")}>
              <span className="font-mono break-all">{delivery.eventId}</span>
            </DetailRow>
            <DetailRow label={t("Attempts")}>{String(delivery.attempts)}</DetailRow>
            <DetailRow label={t("Last delivery")}>{delivery.lastAttemptOn ? formatDateTime(delivery.lastAttemptOn) : null}</DetailRow>
            {delivery.nextAttemptOn && delivery.attempts > 0 ? <DetailRow label={t("Next attempt")}>{formatDateTime(delivery.nextAttemptOn)}</DetailRow> : null}
            <DetailRow label={t("Reply")}>{delivery.responseStatus ? `HTTP ${delivery.responseStatus}` : null}</DetailRow>
            {delivery.error ? (
              <DetailRow label={t("Error")}>
                <span className="break-all">{delivery.error}</span>
              </DetailRow>
            ) : null}
          </DetailList>
        </DetailSection>
        <Section title={t("What was sent")}>
          <Code>{JSON.stringify(JSON.parse(payload), null, 2)}</Code>
        </Section>
      </div>
    </DialogView>
  )
}
