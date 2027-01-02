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
    toast.success(t("Đã chép"))
    setTimeout(() => setCopied(false), 1500)
  }
  return (
    <Field label={label} htmlFor={id} hint={hint}>
      <InputGroup>
        <InputGroupInput id={id} className="font-mono" readOnly value={value} onFocus={(event) => event.target.select()} />
        <InputGroupAddon align="inline-end">
          <InputGroupButton type="button" aria-label={t("Chép")} onClick={copy}>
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
      <AlertTitle>{t("Chỉ hiện một lần")}</AlertTitle>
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
      toast.success(t("Đã xoá khoá {0}", [key.name]))
      queryClient.invalidateQueries({ queryKey: KEYS })
    },
  })

  return (
    <>
      <PageHeader
        title={t("Khoá API")}
        description={t("Cho phần mềm khác (kế toán, ERP…) gọi API quản trị. Khoá làm việc thay người tạo, trong phạm vi các quyền được cấp.")}
        actions={
          <Button render={<Link to="/api-keys/new" />}>
            <PlusIcon aria-hidden /> {t("Tạo khoá")}
          </Button>
        }
      />
      {keys.error ? (
        <ErrorState error={keys.error} />
      ) : (
        <DataTable
          caption={t("Khoá API")}
          rows={keys.data}
          isLoading={keys.isLoading}
          getRowKey={(key) => key.id}
          rowHref={(key) => (key.canEdit ? `/api-keys/${key.id}` : undefined)}
          empty={<EmptyState title={t("Chưa có khoá API")} description={t("Tạo một khoá cho mỗi phần mềm, chỉ với những quyền nó cần.")} />}
          columns={[
            {
              key: "name",
              header: t("Tên"),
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
            { key: "permissions", header: t("Quyền"), sortValue: (key) => key.permissions.length, cell: (key) => t("{0} quyền", [key.permissions.length]) },
            { key: "owner", header: t("Người tạo"), sortValue: (key) => key.owner, cell: (key) => key.owner },
            {
              key: "used",
              header: t("Dùng lần cuối"),
              sortValue: (key) => key.lastUsedOn ?? "",
              cell: (key) =>
                key.lastUsedOn ? (
                  <span title={`${formatDateTime(key.lastUsedOn)}${key.lastUsedIp ? ` · ${key.lastUsedIp}` : ""}`}>{timeAgo(key.lastUsedOn)}</span>
                ) : (
                  <span className="text-muted-foreground">{t("Chưa dùng")}</span>
                ),
            },
            {
              key: "expires",
              header: t("Hết hạn"),
              sortValue: (key) => key.expiresOn ?? "9",
              cell: (key) => (key.expiresOn ? formatDateTime(key.expiresOn) : <span className="text-muted-foreground">{t("Không hết hạn")}</span>),
            },
            {
              key: "status",
              header: t("Trạng thái"),
              sortValue: (key) => Number(key.isUsable),
              // Off although it has not expired: the account of the person who made it is disabled.
              cell: (key) => (
                <StatusDot tone={key.isUsable ? "green" : "grey"}>
                  {key.isUsable ? t("Đang dùng") : key.expiresOn && new Date(key.expiresOn) <= new Date() ? t("Đã hết hạn") : t("Người tạo đã bị khoá")}
                </StatusDot>
              ),
            },
            {
              key: "actions",
              header: <span className="sr-only">{t("Thao tác")}</span>,
              className: "w-20 text-right",
              cell: (key) => (
                <ConfirmAction
                  trigger={
                    <Button variant="ghost" size="icon-sm" aria-label={t("Xoá {0}", [key.name])} className="text-destructive hover:text-destructive">
                      <Trash2Icon />
                    </Button>
                  }
                  title={t("Xoá khoá {0}?", [key.name])}
                  description={t("Phần mềm đang dùng khoá này sẽ bị từ chối ngay.")}
                  confirmLabel={t("Xoá khoá")}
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
        toast.success(t("Đã lưu khoá {0}", [form.name]))
        close()
      }
    },
    onError: (error) => setErrors({ form: error.message }),
    meta: { silent: true },
  })

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const next: Record<string, string> = {}
    if (!form.name.trim()) next.name = t("Nhập tên khoá.")
    if (!form.permissions.length) next.form = t("Chọn ít nhất một quyền cho khoá.")
    setErrors(next)
    if (!Object.keys(next).length) save.mutate()
  }

  if (secret)
    return (
      <DialogView title={t("Khoá {0} đã sẵn sàng", [form.name])}>
        <div className="grid gap-4">
          <OnceNotice>{t("Chép khoá và cất ở nơi an toàn ngay bây giờ. Cửa hàng chỉ giữ dấu vân tay của khoá nên không thể xem lại; mất khoá thì xoá và tạo khoá mới.")}</OnceNotice>
          <Section title={t("Khoá API")}>
            <SecretField id="key" label={t("Khoá")} value={secret} />
          </Section>
          <Section title={t("Cách gọi")} description={t("Gửi khoá trong header Authorization của mỗi yêu cầu. Ví dụ đọc 20 đơn hàng mới nhất:")}>
            <Code>{`curl -X POST ${window.location.origin}/api/orders/grid \\
  -H "Authorization: Bearer ${secret}" \\
  -H "Content-Type: application/json" \\
  -d '{"pagination":{"start":0,"number":20},"search":{},"sort":{}}'`}</Code>
          </Section>
        </div>
      </DialogView>
    )

  const title = isNew ? t("Tạo khoá API") : t("Sửa khoá API")
  if (catalog.error || keys.error || (!isNew && keys.data && !saved)) return <DialogLoading title={title} error={catalog.error ?? keys.error ?? new Error(t("Không tìm thấy khoá."))} />
  if (!catalog.data || (!isNew && !saved)) return <DialogLoading title={title} />

  return (
    <DialogForm title={title} onSubmit={submit} submitting={save.isPending} submitLabel={isNew ? t("Tạo khoá") : t("Lưu thay đổi")}>
      <div className="grid gap-4">
        {errors.form ? (
          <Alert variant="destructive">
            <AlertTriangleIcon aria-hidden />
            <AlertDescription>{errors.form}</AlertDescription>
          </Alert>
        ) : null}
        <Section title={t("Thông tin khoá")}>
          <Field label={t("Tên")} htmlFor="name" required error={errors.name} hint={t("Tên phần mềm sẽ dùng khoá, ví dụ MISA.")}>
            <Input id="name" value={form.name} maxLength={200} aria-invalid={!!errors.name} onChange={(event) => setForm((f) => ({ ...f, name: event.target.value }))} />
          </Field>
          <Field label={t("Hết hạn")} htmlFor="expires" hint={t("Để trống nếu khoá không hết hạn.")}>
            <DateTimePicker id="expires" value={form.expiresOn} defaultTime="23:59" onChange={(value) => setForm((f) => ({ ...f, expiresOn: value }))} />
          </Field>
        </Section>
        <Section title={t("Quyền của khoá")} description={t("Chỉ gồm những quyền bạn đang có; khi bạn mất quyền nào, khoá cũng mất quyền đó. Nhân sự, cài đặt hệ thống và các khoá không mở cho khoá API.")}>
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
  "order.created": t("Có đơn hàng mới"),
  "order.updated": t("Đơn hàng đổi trạng thái hoặc được sửa"),
  "order.refunded": t("Đã hoàn tiền cho đơn hàng"),
  "shipment.created": t("Đã tạo vận đơn"),
  "shipment.updated": t("Vận đơn đổi trạng thái"),
  "customer.registered": t("Khách đăng ký tài khoản"),
  "stock.low": t("Sản phẩm sắp hết hàng"),
  ping: t("Gửi thử"),
}
const eventLabel = (name: string) => EVENT_LABEL[name] ?? name

const DELIVERY_STATUS: Record<number, { label: string; tone: StatusTone }> = {
  10: { label: t("Đang chờ gửi"), tone: "amber" },
  20: { label: t("Đã nhận"), tone: "green" },
  30: { label: t("Không gửi được"), tone: "red" },
}
const deliveryStatus = (status: number) => DELIVERY_STATUS[status] ?? { label: String(status), tone: "grey" as const }

const HOOKS = ["webhooks"]

/** Says how a delivery sent just now went. */
function toastDelivery(delivery: Delivery) {
  if (delivery.status === 20) toast.success(t("Bên nhận đã trả lời HTTP {0}", [delivery.responseStatus]))
  else if (delivery.attempts === 0) toast.info(t("Đang gửi, xem kết quả trong danh sách."))
  else toast.error(delivery.responseStatus ? t("Bên nhận trả lời HTTP {0}", [delivery.responseStatus]) : t("Không gửi được"), { description: delivery.error ?? undefined })
}

export function WebhookListPage() {
  const hooks = useQuery({ queryKey: HOOKS, queryFn: () => api<Webhook[]>("/api/webhooks") })
  return (
    <>
      <PageHeader
        title="Webhook"
        description={t("Báo cho phần mềm khác ngay khi có đơn hàng, vận đơn, khách mới… bằng một yêu cầu POST có chữ ký. Bên nhận không trả lời thì cửa hàng gửi lại nhiều lần trong khoảng hai ngày.")}
        actions={
          <Button render={<Link to="/webhooks/new" />}>
            <PlusIcon aria-hidden /> {t("Thêm webhook")}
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
          empty={<EmptyState title={t("Chưa có webhook")} description={t("Thêm địa chỉ của phần mềm cần nhận thông báo.")} />}
          columns={[
            {
              key: "name",
              header: t("Tên"),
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
            { key: "events", header: t("Sự kiện"), sortValue: (hook) => hook.events.length, cell: (hook) => <span title={hook.events.map(eventLabel).join("\n")}>{t("{0} sự kiện", [hook.events.length])}</span> },
            {
              key: "last",
              header: t("Lần gửi gần nhất"),
              sortValue: (hook) => hook.lastDeliveryOn ?? "",
              cell: (hook) =>
                hook.lastStatus === null ? (
                  <span className="text-muted-foreground">{t("Chưa gửi")}</span>
                ) : (
                  <span className="flex flex-wrap items-center gap-x-3">
                    <StatusDot tone={deliveryStatus(hook.lastStatus).tone}>{deliveryStatus(hook.lastStatus).label}</StatusDot>
                    <span className="text-muted-foreground">{timeAgo(hook.lastDeliveryOn!)}</span>
                  </span>
                ),
            },
            { key: "failed", header: t("Không gửi được"), className: "tabular-nums", sortValue: (hook) => hook.failedCount, cell: (hook) => hook.failedCount },
            { key: "status", header: t("Trạng thái"), sortValue: (hook) => Number(hook.isActive), cell: (hook) => <StatusDot tone={hook.isActive ? "green" : "grey"}>{hook.isActive ? t("Đang bật") : t("Đã tắt")}</StatusDot> },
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
      <OnceNotice>{t("Chép mã ký sang phần mềm nhận ngay bây giờ: cửa hàng không hiện lại mã này. Mất mã thì tạo mã ký mới.")}</OnceNotice>
      <Section title={t("Mã ký")} description={t("Mỗi yêu cầu có header X-Vibe-Signature: t=<giờ gửi>,v1=<chữ ký>. Chữ ký là HMAC-SHA256 (hex) của chuỗi \"<giờ gửi>.<nội dung>\" với mã ký.")}>
        <SecretField id="secret" label={t("Mã ký")} value={secret} />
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
        toast.success(t("Đã lưu webhook {0}", [form.name]))
        close()
      }
    },
    onError: (error) => setErrors({ form: error.message }),
    meta: { silent: true },
  })

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const next: Record<string, string> = {}
    if (!form.name.trim()) next.name = t("Nhập tên webhook.")
    if (!/^https?:\/\/./i.test(form.url.trim())) next.url = t("Địa chỉ nhận phải là địa chỉ http(s) đầy đủ.")
    if (!form.events.length) next.events = t("Chọn ít nhất một sự kiện.")
    setErrors(next)
    if (!Object.keys(next).length) save.mutate()
  }

  if (created)
    return (
      <DialogView
        title={t("Đã thêm webhook {0}", [form.name])}
        actions={
          <Button type="button" onClick={() => navigate(`/webhooks/${created.id}`, { replace: true })}>
            {t("Mở webhook để gửi thử")}
          </Button>
        }
      >
        <SecretView secret={created.secret} />
      </DialogView>
    )

  const title = isNew ? t("Thêm webhook") : t("Sửa webhook")
  if (!events.data || (!isNew && !detail.data)) return <DialogLoading title={title} error={events.error ?? detail.error} />
  return (
    <DialogForm title={title} onSubmit={submit} submitting={save.isPending} submitLabel={isNew ? t("Thêm webhook") : t("Lưu thay đổi")}>
      <div className="grid gap-4">
        {errors.form ? (
          <Alert variant="destructive">
            <AlertTriangleIcon aria-hidden />
            <AlertDescription>{errors.form}</AlertDescription>
          </Alert>
        ) : null}
        <Section title={t("Bên nhận")}>
          <Field label={t("Tên")} htmlFor="name" required error={errors.name}>
            <Input id="name" value={form.name} maxLength={200} aria-invalid={!!errors.name} onChange={(event) => setForm((f) => ({ ...f, name: event.target.value }))} />
          </Field>
          <Field label={t("Địa chỉ nhận")} htmlFor="url" required error={errors.url} hint={t("Cửa hàng gửi POST có nội dung JSON tới địa chỉ này. Nên dùng https.")}>
            <Input id="url" inputMode="url" placeholder="https://erp.example.com/vibecommerce" value={form.url} maxLength={2048} aria-invalid={!!errors.url} onChange={(event) => setForm((f) => ({ ...f, url: event.target.value }))} />
          </Field>
          <SwitchField
            id="active"
            label={t("Đang bật")}
            description={t("Khi tắt, sự kiện mới không được ghi lại; những sự kiện đang chờ sẽ gửi tiếp khi bật lại.")}
            checked={form.isActive}
            onCheckedChange={(checked) => setForm((f) => ({ ...f, isActive: checked }))}
          />
        </Section>
        <Section title={t("Sự kiện")} description={t("Đơn hàng và khách hàng gồm cả tên, số điện thoại, địa chỉ: chỉ gửi tới phần mềm bạn tin tưởng.")}>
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
            <SendIcon aria-hidden /> {test.isPending ? t("Đang gửi…") : t("Gửi thử")}
          </Button>
          <Button variant="outline" render={<Link to="edit" />}>
            <PencilIcon aria-hidden /> {t("Sửa")}
          </Button>
          <ConfirmAction
            trigger={
              <Button type="button" variant="outline">
                <KeyRoundIcon aria-hidden /> {t("Tạo mã ký mới")}
              </Button>
            }
            title={t("Tạo mã ký mới?")}
            description={t("Mã cũ ngừng dùng ngay: phần mềm nhận sẽ từ chối yêu cầu cho tới khi bạn nhập mã mới vào đó.")}
            confirmLabel={t("Tạo mã ký mới")}
            onConfirm={async () => setSecret((await api<{ secret: string }>(`/api/webhooks/${id}/secret`, { method: "POST" })).secret)}
          />
          <ConfirmAction
            trigger={
              <Button type="button" variant="ghost" className="text-destructive hover:text-destructive">
                <Trash2Icon aria-hidden /> {t("Xoá")}
              </Button>
            }
            title={t("Xoá webhook {0}?", [hook.name])}
            description={t("Cửa hàng ngừng báo cho phần mềm này, và lịch sử gửi cũng bị xoá.")}
            confirmLabel={t("Xoá webhook")}
            onConfirm={async () => {
              await api(`/api/webhooks/${id}`, { method: "DELETE" })
              toast.success(t("Đã xoá webhook {0}", [hook.name]))
              close()
              queryClient.invalidateQueries({ queryKey: HOOKS, exact: true })
            }}
          />
        </>
      }
    >
      <div className="grid gap-4">
        {secret ? <SecretView secret={secret} /> : null}
        <DetailSection title={t("Thông tin")} actions={<StatusChip tone={hook.isActive ? "green" : "grey"}>{hook.isActive ? t("Đang bật") : t("Đã tắt")}</StatusChip>}>
          <DetailList>
            <DetailRow label={t("Địa chỉ nhận")}>
              <span className="break-all">{hook.url}</span>
            </DetailRow>
            <DetailRow label={t("Sự kiện")}>
              <ul className="grid gap-1">
                {hook.events.map((name) => (
                  <li key={name}>{eventLabel(name)}</li>
                ))}
              </ul>
            </DetailRow>
          </DetailList>
        </DetailSection>
        <Section
          title={t("Lịch sử gửi")}
          description={t("Giữ 30 ngày. Bấm một dòng để xem nội dung đã gửi.")}
          actions={
            <SelectInput
              value={status}
              onValueChange={(value) => {
                setStatus(value)
                setPage(1)
              }}
              clearLabel={t("Mọi trạng thái")}
              aria-label={t("Trạng thái")}
              options={Object.entries(DELIVERY_STATUS).map(([value, x]) => ({ value, label: x.label }))}
            />
          }
        >
          {deliveries.error ? (
            <ErrorState error={deliveries.error} />
          ) : (
            <DataTable
              caption={t("Lịch sử gửi")}
              rows={deliveries.data?.items}
              isLoading={deliveries.isLoading}
              getRowKey={(x) => x.id}
              rowHref={(x) => `/webhooks/${id}/deliveries/${x.id}`}
              page={page}
              pageCount={deliveries.data?.numberOfPages ?? 1}
              total={deliveries.data?.totalRecord}
              onPageChange={setPage}
              empty={<EmptyState title={t("Chưa gửi gì")} description={t("Bấm \"Gửi thử\" để kiểm tra phần mềm nhận.")} />}
              columns={[
                {
                  key: "event",
                  header: t("Sự kiện"),
                  cell: (x) => (
                    <Link to={`deliveries/${x.id}`} className="font-medium hover:underline">
                      {eventLabel(x.event)}
                    </Link>
                  ),
                },
                { key: "status", header: t("Trạng thái"), cell: (x) => <StatusDot tone={deliveryStatus(x.status).tone}>{deliveryStatus(x.status).label}</StatusDot> },
                { key: "answer", header: t("Trả lời"), cell: (x) => (x.responseStatus ? `HTTP ${x.responseStatus}` : <span className="text-muted-foreground">—</span>) },
                { key: "attempts", header: t("Số lần gửi"), className: "tabular-nums", cell: (x) => x.attempts },
                { key: "time", header: t("Thời gian"), className: "whitespace-nowrap text-muted-foreground", cell: (x) => formatDateTime(x.createdOn) },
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
  if (!detail.data) return <DialogLoading title={t("Lần gửi")} error={detail.error} />
  const { delivery, payload } = detail.data
  return (
    <DialogView
      title={eventLabel(delivery.event)}
      description={formatDateTime(delivery.createdOn)}
      actions={
        <Button type="button" disabled={resend.isPending} onClick={() => resend.mutate()}>
          <RefreshCwIcon aria-hidden /> {resend.isPending ? t("Đang gửi…") : t("Gửi lại")}
        </Button>
      }
    >
      <div className="grid gap-4">
        <DetailSection title={t("Kết quả")} actions={<StatusChip tone={deliveryStatus(delivery.status).tone}>{deliveryStatus(delivery.status).label}</StatusChip>}>
          <DetailList>
            <DetailRow label={t("Sự kiện")}>
              <span className="font-mono">{delivery.event}</span>
            </DetailRow>
            <DetailRow label={t("Mã sự kiện")} hint={t("Giữ nguyên khi gửi lại: bên nhận dựa vào mã này để bỏ qua sự kiện đã xử lý.")}>
              <span className="font-mono break-all">{delivery.eventId}</span>
            </DetailRow>
            <DetailRow label={t("Số lần gửi")}>{String(delivery.attempts)}</DetailRow>
            <DetailRow label={t("Lần gửi gần nhất")}>{delivery.lastAttemptOn ? formatDateTime(delivery.lastAttemptOn) : null}</DetailRow>
            {delivery.nextAttemptOn && delivery.attempts > 0 ? <DetailRow label={t("Gửi lại lúc")}>{formatDateTime(delivery.nextAttemptOn)}</DetailRow> : null}
            <DetailRow label={t("Trả lời")}>{delivery.responseStatus ? `HTTP ${delivery.responseStatus}` : null}</DetailRow>
            {delivery.error ? (
              <DetailRow label={t("Lỗi")}>
                <span className="break-all">{delivery.error}</span>
              </DetailRow>
            ) : null}
          </DetailList>
        </DetailSection>
        <Section title={t("Nội dung đã gửi")}>
          <Code>{JSON.stringify(JSON.parse(payload), null, 2)}</Code>
        </Section>
      </div>
    </DialogView>
  )
}
