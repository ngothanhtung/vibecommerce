import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { AlertTriangleIcon, BanIcon, ClipboardCheckIcon, RotateCcwIcon, SendIcon } from "lucide-react"
import { useState, type FormEvent, type ReactNode } from "react"
import { Link, useNavigate, useParams, useSearchParams } from "react-router"
import { toast } from "sonner"
import { EmptyState, ErrorState, Field, PageHeader, Section } from "@/components/common"
import { FilterBar, SearchInput } from "@/components/data-filter"
import { DataTable, useUrlSort } from "@/components/data-table"
import { DetailBody, DetailList, DetailRow, DetailSection } from "@/components/detail-section"
import { DialogForm, DialogLoading, DialogView, useRouteDialog } from "@/components/form-dialog"
import { StatusChip, StatusDot, type StatusTone } from "@/components/status"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Field as UiField, FieldLabel } from "@/components/ui/field"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { ApiError, api, fetchGrid } from "@/lib/api"
import { EMAIL_LANE, EMAIL_STATUS, EMAIL_TYPE, emailError, emailStatus, emailType } from "@/lib/emails"
import { useUrlFilters, type FilterDef } from "@/lib/filters"
import { formatDateTime, timeAgo } from "@/lib/format"
import { t } from "@/lib/i18n"
import { Can, useCan } from "@/lib/session"
import { usePageSize } from "@/lib/ui-store"

/* The email log (api/email-jobs): what the store sent or is about to send. Addresses come masked, the content never comes. */

type EmailJob = {
  id: number
  type: string
  lane: number
  status: number
  recipient: string
  locale: string
  businessType: string | null
  businessId: number | null
  attemptCount: number
  maxAttempts: number
  createdOn: string
  nextAttemptOn: string | null
  expiresOn: string | null
  acceptedOn: string | null
  errorCode: string | null
}

type EmailAttempt = {
  attemptNo: number
  startedOn: string
  finishedOn: string | null
  outcome: number
  provider: string | null
  providerMessageId: string | null
  errorCode: string | null
  detail: string | null
  durationMs: number | null
}

type EmailAction = { action: string; actor: string; reason: string; evidence: string | null; newJobId: number | null; createdOn: string }

type EmailJobDetail = {
  job: EmailJob
  parentId: number | null
  traceId: string | null
  attempts: EmailAttempt[]
  actions: EmailAction[]
  canRetry: boolean
  canCancel: boolean
  canReconcile: boolean
  canResend: boolean
}

type EmailSummary = {
  waiting: number
  due: number
  oldestDueOn: string | null
  unknown: number
  workerEnabled: boolean
  isConfigured: boolean
  lastRunOn: string | null
  pausedUntil: string | null
}

const JOBS = ["email-jobs"]
/** The queue moves by itself: what is on screen follows it. */
const REFRESH_MS = 10_000
/** The worker looks at least every few seconds while it runs. */
const WORKER_SILENT_MS = 2 * 60_000

const OUTCOME: Record<number, { label: string; tone: StatusTone }> = {
  0: { label: t("Sending"), tone: "blue" },
  10: { label: t("Taken by the mail server"), tone: "green" },
  20: { label: t("Failed, to be retried"), tone: "amber" },
  30: { label: t("Refused"), tone: "red" },
  40: { label: t("Result unknown"), tone: "red" },
}

const ACTION: Record<string, string> = {
  retry: t("Tried once more"),
  cancel: t("Canceled"),
  accepted: t("Settled as sent"),
  failed: t("Settled as not sent"),
  resend: t("Sent again"),
}

/** Pages of what an email is about; accounts have several kinds of page, so only their number is shown. */
const BUSINESS: Record<string, { label: (id: number) => string; to?: string; permission?: string }> = {
  order: { label: (id) => t("Order #{0}", [id]), to: "/orders", permission: "orders.view" },
  shipment: { label: (id) => t("Shipment #{0}", [id]), to: "/shipments", permission: "shipments.view" },
  "gift-card": { label: (id) => t("Gift card #{0}", [id]), to: "/gift-cards", permission: "gift-cards.view" },
  affiliate: { label: (id) => t("Affiliate #{0}", [id]), to: "/affiliates", permission: "affiliates.view" },
  product: { label: (id) => t("Product #{0}", [id]), to: "/products" },
  user: { label: (id) => t("Account #{0}", [id]) },
}

function About({ job }: { job: EmailJob }) {
  const can = useCan()
  if (!job.businessType) return null
  const page = BUSINESS[job.businessType]
  const label = page && job.businessId ? page.label(job.businessId) : job.businessType === "inventory" ? t("Inventory") : job.businessType
  return page?.to && job.businessId && (!page.permission || can(page.permission)) ? (
    <Link to={`${page.to}/${job.businessId}`} className="hover:underline">
      {label}
    </Link>
  ) : (
    label
  )
}

const FILTERS: FilterDef[] = [
  { key: "status", field: "Status", label: t("Status"), type: "multi", numeric: true, options: Object.entries(EMAIL_STATUS).map(([value, { label }]) => ({ value, label })) },
  { key: "type", field: "Type", label: t("Type"), type: "multi", options: Object.entries(EMAIL_TYPE).map(([value, label]) => ({ value, label })) },
  { key: "lane", field: "Lane", label: t("Priority"), type: "multi", numeric: true, options: Object.entries(EMAIL_LANE).map(([value, label]) => ({ value, label })) },
  { key: "created", field: "Created", label: t("Created on"), type: "date" },
]

export function EmailJobListPage() {
  const [params, setParams] = useSearchParams()
  const page = Number(params.get("page") ?? 1)
  const q = params.get("q") ?? ""
  const filters = useUrlFilters(FILTERS)
  const [sort, setSort] = useUrlSort({ predicate: "Id", reverse: true })
  const pageSize = usePageSize()

  const query = useQuery({
    queryKey: [...JOBS, page, pageSize, sort, q, filters.search],
    queryFn: () => fetchGrid<EmailJob>("/api/email-jobs/grid", { page, pageSize, search: { Search: q || undefined, ...filters.search }, sort }),
    placeholderData: keepPreviousData,
    refetchInterval: REFRESH_MS,
  })

  const update = (next: Record<string, string | number | undefined>) => {
    const merged = new URLSearchParams(params)
    for (const [key, value] of Object.entries(next)) {
      if (value === undefined || value === "" || (key === "page" && value === 1)) merged.delete(key)
      else merged.set(key, String(value))
    }
    setParams(merged)
  }

  return (
    <>
      <PageHeader title={t("Email log")} description={t("Emails the store sends to customers and staff. Taken by the mail server does not prove that the email reached the mailbox.")} />
      <QueueSummary onUnknown={() => filters.set("status", "70")} />
      <div className="mb-4">
        <FilterBar defs={FILTERS} filters={filters}>
          <SearchInput label={t("Search by the number of the order, shipment or email")} placeholder={t("Number, for example 1024")} value={q} onChange={(value) => update({ q: value, page: 1 })} />
        </FilterBar>
      </div>
      {query.error ? (
        <ErrorState error={query.error} />
      ) : (
        <DataTable
          caption={t("Email log")}
          sort={sort}
          onSortChange={setSort}
          rows={query.data?.items}
          isLoading={query.isLoading}
          getRowKey={(job) => job.id}
          rowHref={(job) => `/email-jobs/${job.id}`}
          page={page}
          pageCount={query.data?.numberOfPages ?? 1}
          total={query.data?.totalRecord}
          onPageChange={(next) => update({ page: next })}
          empty={<EmptyState title={t("No emails")} description={t("Try other filters or clear the search.")} />}
          columns={[
            {
              key: "type",
              sortKey: "Type",
              header: t("Email"),
              cell: (job) => (
                <div className="grid">
                  <Link to={`/email-jobs/${job.id}`} className="font-medium hover:underline">
                    {emailType(job.type)}
                  </Link>
                  <span className="text-xs text-muted-foreground">
                    #{job.id}
                    {job.lane === 10 ? ` · ${EMAIL_LANE[10]}` : ""}
                  </span>
                </div>
              ),
            },
            { key: "recipient", header: t("Sent to"), cell: (job) => job.recipient },
            { key: "about", sortKey: "BusinessId", header: t("Related to"), cell: (job) => <About job={job} /> },
            {
              key: "status",
              sortKey: "Status",
              header: t("Status"),
              cell: (job) => (
                <div className="grid max-w-80">
                  <StatusDot tone={emailStatus(job.status).tone}>{emailStatus(job.status).label}</StatusDot>
                  {job.errorCode && job.status !== 50 ? <span className="text-xs text-muted-foreground">{emailError(job.errorCode)}</span> : null}
                </div>
              ),
            },
            { key: "attempts", sortKey: "AttemptCount", header: t("Attempts"), className: "tabular-nums", cell: (job) => `${job.attemptCount}/${job.maxAttempts}` },
            {
              key: "next",
              sortKey: "AvailableOn",
              header: t("Next attempt"),
              className: "whitespace-nowrap text-muted-foreground",
              cell: (job) => (job.nextAttemptOn ? (new Date(job.nextAttemptOn) <= new Date() ? t("As soon as possible") : formatDateTime(job.nextAttemptOn)) : null),
            },
            { key: "created", sortKey: "CreatedOn", header: t("Created on"), className: "whitespace-nowrap text-muted-foreground", cell: (job) => formatDateTime(job.createdOn) },
          ]}
        />
      )}
    </>
  )
}

/** Figures of the queue, and why nothing is being sent when that is so. */
function QueueSummary({ onUnknown }: { onUnknown: () => void }) {
  const can = useCan()
  const { data, dataUpdatedAt } = useQuery({ queryKey: [...JOBS, "summary"], queryFn: () => api<EmailSummary>("/api/email-jobs/summary"), refetchInterval: REFRESH_MS })
  const silent = !!data && (!data.lastRunOn || dataUpdatedAt - new Date(data.lastRunOn).getTime() > WORKER_SILENT_MS)
  const settings = can("settings.system.manage") ? (
    <Link to="/settings/email">{t("Open the settings of outgoing email")}</Link>
  ) : null
  const problem: [string, ReactNode] | null = !data
    ? null
    : !data.isConfigured
      ? [t("No mail server is set up"), <>{t("Emails are kept and go out once it is.")} {settings}</>]
      : !data.workerEnabled
        ? [t("Sending is turned off"), <>{t("Emails are kept and go out once it is on again.")} {settings}</>]
        : data.pausedUntil
          ? [t("The mail server refused the user name or password."), <>{t("Sending is paused until {0}.", [formatDateTime(data.pausedUntil)])} {settings}</>]
          : silent
            ? [t("The sending worker is not running"), t("Emails are kept. Restart the back office API if this message stays.")]
            : null
  const cards: { label: string; value: ReactNode }[] = [
    { label: t("Waiting to be sent"), value: data?.waiting },
    { label: t("Waiting longest since"), value: data?.oldestDueOn ? timeAgo(data.oldestDueOn) : t("Nothing due") },
    {
      label: t("To be settled"),
      value: data?.unknown ? (
        <button type="button" className="text-destructive hover:underline" onClick={onUnknown}>
          {data.unknown}
        </button>
      ) : (
        data?.unknown
      ),
    },
    { label: t("Worker last ran"), value: data?.lastRunOn ? timeAgo(data.lastRunOn) : t("Not yet") },
  ]
  return (
    <div className="mb-4 grid gap-4">
      {problem ? (
        <Alert variant="destructive">
          <AlertTriangleIcon aria-hidden />
          <AlertTitle>{problem[0]}</AlertTitle>
          <AlertDescription>
            <p>{problem[1]}</p>
          </AlertDescription>
        </Alert>
      ) : null}
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {cards.map((card) => (
          <Card key={card.label} className="rounded-lg">
            <CardHeader>
              <CardDescription>{card.label}</CardDescription>
              <CardTitle className="tabular-nums">{data ? card.value : <Skeleton className="h-5 w-20" />}</CardTitle>
            </CardHeader>
          </Card>
        ))}
      </div>
    </div>
  )
}

const useEmailJob = (id: string | undefined) =>
  useQuery({ queryKey: [...JOBS, "detail", id], queryFn: () => api<EmailJobDetail>(`/api/email-jobs/${id}`), refetchInterval: REFRESH_MS })

export function EmailJobDetailPage() {
  const { id } = useParams()
  const detail = useEmailJob(id)
  if (!detail.data) return <DialogLoading title={t("Email")} error={detail.error} />
  const { job, parentId, traceId, attempts, actions, canRetry, canCancel, canReconcile, canResend } = detail.data
  const status = emailStatus(job.status)
  const act = (action: string, label: string, icon: ReactNode) => (
    <Button variant="outline" render={<Link to={`/email-jobs/${id}/${action}`} />}>
      {icon} {label}
    </Button>
  )
  return (
    <DialogView
      title={`${emailType(job.type)} #${job.id}`}
      description={formatDateTime(job.createdOn)}
      actions={
        <Can permission="mail.manage">
          {canRetry ? act("retry", t("Try once more"), <RotateCcwIcon aria-hidden />) : null}
          {canReconcile ? act("reconcile", t("Settle"), <ClipboardCheckIcon aria-hidden />) : null}
          {canResend ? act("resend", t("Send again"), <SendIcon aria-hidden />) : null}
          {canCancel ? act("cancel", t("Cancel this email"), <BanIcon aria-hidden />) : null}
        </Can>
      }
    >
      <div className="grid gap-4">
        {job.status === 70 ? (
          <Alert>
            <AlertTriangleIcon aria-hidden />
            <AlertTitle>{t("Nobody knows whether this email was sent")}</AlertTitle>
            <AlertDescription>
              {t("It is not sent again by itself, so the recipient never gets it twice. Look it up in the log of the mail server with the message id below, then settle it here.")}
            </AlertDescription>
          </Alert>
        ) : null}
        <DetailSection title={t("Email")} actions={<StatusChip tone={status.tone}>{status.label}</StatusChip>}>
          <DetailList>
            <DetailRow label={t("Sent to")}>{job.recipient}</DetailRow>
            <DetailRow label={t("Related to")}>{job.businessType ? <About job={job} /> : null}</DetailRow>
            <DetailRow label={t("Language")}>{job.locale}</DetailRow>
            <DetailRow label={t("Priority")}>{EMAIL_LANE[job.lane] ?? job.lane}</DetailRow>
            <DetailRow label={t("Attempts")}>{`${job.attemptCount}/${job.maxAttempts}`}</DetailRow>
            {job.nextAttemptOn ? <DetailRow label={t("Next attempt")}>{formatDateTime(job.nextAttemptOn)}</DetailRow> : null}
            {job.expiresOn ? <DetailRow label={t("Of no use after")}>{formatDateTime(job.expiresOn)}</DetailRow> : null}
            {job.acceptedOn ? <DetailRow label={t("Taken by the mail server")}>{formatDateTime(job.acceptedOn)}</DetailRow> : null}
            {job.errorCode && job.status !== 50 ? (
              <DetailRow label={t("Problem")}>
                {emailError(job.errorCode)}
                <span className="block font-mono text-xs text-muted-foreground">{job.errorCode}</span>
              </DetailRow>
            ) : null}
            {parentId ? (
              <DetailRow label={t("Copy of")}>
                <Link to={`/email-jobs/${parentId}`} className="hover:underline">
                  #{parentId}
                </Link>
              </DetailRow>
            ) : null}
            {traceId ? (
              <DetailRow label={t("Trace id")} hint={t("To find the request in the server's logs.")}>
                <span className="font-mono text-xs break-all">{traceId}</span>
              </DetailRow>
            ) : null}
          </DetailList>
        </DetailSection>
        <DetailSection title={t("Attempts")}>
          {attempts.length ? (
            <ol className="divide-y">
              {attempts.map((attempt) => {
                const outcome = OUTCOME[attempt.outcome] ?? { label: String(attempt.outcome), tone: "grey" as const }
                return (
                  <li key={attempt.attemptNo} className="grid gap-1 px-4 py-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-x-4">
                      <StatusDot tone={outcome.tone}>
                        {attempt.attemptNo}. {outcome.label}
                      </StatusDot>
                      <span className="text-muted-foreground tabular-nums">
                        {formatDateTime(attempt.startedOn)}
                        {attempt.durationMs === null ? "" : ` · ${attempt.durationMs} ms`}
                      </span>
                    </div>
                    {attempt.errorCode ? <span>{emailError(attempt.errorCode)}</span> : null}
                    {attempt.detail ? <span className="font-mono text-xs break-words text-muted-foreground">{attempt.detail}</span> : null}
                    {attempt.providerMessageId ? <span className="font-mono text-xs break-all text-muted-foreground">{attempt.providerMessageId}</span> : null}
                  </li>
                )
              })}
            </ol>
          ) : (
            <DetailBody className="text-sm text-muted-foreground">{t("The mail server was not called yet.")}</DetailBody>
          )}
        </DetailSection>
        {actions.length ? (
          <DetailSection title={t("Done by staff")}>
            <ol className="divide-y">
              {actions.map((entry, index) => (
                <li key={index} className="grid gap-1 px-4 py-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-x-4">
                    <span className="font-medium">
                      {ACTION[entry.action] ?? entry.action}
                      {entry.newJobId ? (
                        <>
                          {" "}
                          <Link to={`/email-jobs/${entry.newJobId}`} className="hover:underline">
                            #{entry.newJobId}
                          </Link>
                        </>
                      ) : null}
                    </span>
                    <span className="text-muted-foreground">
                      {entry.actor} · {formatDateTime(entry.createdOn)}
                    </span>
                  </div>
                  <span>{entry.reason}</span>
                  {entry.evidence ? <span className="text-muted-foreground">{entry.evidence}</span> : null}
                </li>
              ))}
            </ol>
          </DetailSection>
        ) : null}
      </div>
    </DialogView>
  )
}

const ACT: Record<string, { title: string; description: string; submit: string; done: string }> = {
  retry: {
    title: t("Try once more"),
    description: t("The same email gets one more attempt. Its history stays."),
    submit: t("Try once more"),
    done: t("The email will be sent in a moment"),
  },
  resend: {
    title: t("Send again"),
    description: t("The mail server already took this email. The recipient gets a second copy with the same content."),
    submit: t("Send again"),
    done: t("A copy was queued"),
  },
  cancel: {
    title: t("Cancel this email"),
    description: t("It is not sent any more. This cannot be undone."),
    submit: t("Cancel this email"),
    done: t("The email was canceled"),
  },
  reconcile: {
    title: t("Settle"),
    description: t("Say what really happened. Marked as not sent, the email can be tried once more."),
    submit: t("Save"),
    done: t("The result was saved"),
  },
}

/** One dialog for the four actions: each needs a reason, settling also what it is based on. */
export function EmailJobActionPage() {
  const { id, action = "" } = useParams()
  const { close } = useRouteDialog()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  // One id per opened form: sending it again (double click, lost answer) acts once.
  const [requestId] = useState(() => crypto.randomUUID())
  const [reason, setReason] = useState("")
  const [accepted, setAccepted] = useState("")
  const [evidence, setEvidence] = useState("")
  const [error, setError] = useState<string | null>(null)
  const words = ACT[action]
  const settles = action === "reconcile"

  const save = useMutation({
    mutationFn: () =>
      api<{ jobId: number }>(`/api/email-jobs/${id}/${action}`, {
        method: "POST",
        json: { requestId, reason: reason.trim(), ...(settles ? { accepted: accepted === "yes", evidence: evidence.trim() } : {}) },
      }),
    meta: { silent: true },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: JOBS })
      toast.success(words.done, result.jobId === Number(id) ? undefined : { action: { label: t("View"), onClick: () => navigate(`/email-jobs/${result.jobId}`) } })
      close()
    },
    onError: (e) => {
      if (e instanceof ApiError && e.status === 409) {
        // The worker or a colleague was first: show what it is now.
        queryClient.invalidateQueries({ queryKey: JOBS })
        toast.warning(e.message)
        close()
      } else setError(e.message)
    },
  })

  if (!words) return <DialogLoading title={t("Email")} error={new Error(t("This page does not exist."))} />
  const complete = !!reason.trim() && (!settles || (!!accepted && !!evidence.trim()))
  return (
    <DialogForm
      title={words.title}
      description={words.description}
      onSubmit={(event: FormEvent) => {
        event.preventDefault()
        setError(null)
        save.mutate()
      }}
      submitting={save.isPending}
      submitLabel={words.submit}
      submitDisabled={!complete}
    >
      <div className="grid gap-4">
        {error ? (
          <Alert variant="destructive">
            <AlertTriangleIcon aria-hidden />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        <Section title={`${t("Email")} #${id}`}>
          {settles ? (
            <>
              <Field label={t("Result")} required>
                <RadioGroup value={accepted} onValueChange={(value) => setAccepted(String(value))}>
                  {[
                    { value: "yes", label: t("The mail server took it") },
                    { value: "no", label: t("It was not sent") },
                  ].map((option) => (
                    <UiField key={option.value} orientation="horizontal">
                      <RadioGroupItem id={`settle-${option.value}`} value={option.value} />
                      <FieldLabel htmlFor={`settle-${option.value}`} className="font-normal">
                        {option.label}
                      </FieldLabel>
                    </UiField>
                  ))}
                </RadioGroup>
              </Field>
              <Field label={t("How you found out")} htmlFor="email-evidence" required hint={t("For example the line in the log of the mail server, or what the recipient said.")}>
                <Textarea id="email-evidence" rows={3} maxLength={1000} value={evidence} onChange={(e) => setEvidence(e.target.value)} />
              </Field>
            </>
          ) : null}
          <Field label={t("Reason")} htmlFor="email-reason" required hint={t("Kept with the email, together with your name.")}>
            <Textarea id="email-reason" rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
        </Section>
      </div>
    </DialogForm>
  )
}
