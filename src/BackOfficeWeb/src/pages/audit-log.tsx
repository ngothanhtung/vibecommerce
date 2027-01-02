import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { useSearchParams } from "react-router"
import { fetchGrid } from "@/lib/api"
import { formatDateTime } from "@/lib/format"
import { DataTable, useUrlSort } from "@/components/data-table"
import { EmptyState, ErrorState, PageHeader } from "@/components/common"
import { FilterBar, SearchInput } from "@/components/data-filter"
import { useUrlFilters, type FilterDef } from "@/lib/filters"
import { StatusDot } from "@/components/status"
import { usePageSize } from "@/lib/ui-store"
import { t } from "@/lib/i18n"

/* Audit log (api/audit-logs): sign-ins and every change made through the admin API, newest first. */

type AuditRow = {
  id: number
  createdOn: string
  userId: number | null
  userEmail: string | null
  action: string
  entityType: string | null
  entityId: string | null
  description: string | null
  request: string | null
  statusCode: number | null
  ipAddress: string | null
}

/** Sign-in events (written by AccountApiController). */
const AUTH_ACTIONS: Record<string, string> = {
  "auth.login": t("Sign in"),
  "auth.login-failed": t("Sign-in failed"),
  "auth.locked-out": t("Account locked out"),
  "auth.two-factor-failed": t("Wrong two-step code"),
  "auth.logout": t("Log out"),
  "auth.password-reset-requested": t("Password reset requested"),
  "auth.password-reset": t("Reset password"),
  "auth.password-changed": t("Change password"),
  "auth.two-factor-enabled": t("Turn on two-step sign-in"),
  "auth.two-factor-disabled": t("Turn off two-step sign-in"),
  "auth.recovery-codes-renewed": t("New recovery codes"),
}

const METHOD_LABEL: Record<string, string> = { POST: t("Create / action"), PUT: t("Edit"), DELETE: t("Delete"), PATCH: t("Edit") }

const failed = (r: AuditRow) => (r.statusCode ?? 0) >= 400 || r.action.endsWith("-failed") || r.action === "auth.locked-out"

function actionLabel(r: AuditRow) {
  if (AUTH_ACTIONS[r.action]) return AUTH_ACTIONS[r.action]
  const method = r.request?.split(" ")[0] ?? ""
  return `${METHOD_LABEL[method] ?? method} · ${r.entityType ?? r.action}${r.entityId ? ` #${r.entityId}` : ""}`
}

const AUDIT_FILTERS: FilterDef[] = [
  {
    key: "kind",
    field: "Kind",
    label: t("Type"),
    type: "multi",
    options: [
      { value: "auth", label: t("Sign-in & security") },
      { value: "changes", label: t("Data changes") },
    ],
  },
  {
    key: "result",
    field: "Result",
    label: t("Result"),
    type: "multi",
    options: [
      { value: "ok", label: t("Succeeded") },
      { value: "failed", label: t("Failed / refused") },
    ],
  },
  { key: "created", field: "Created", label: t("Time"), type: "date" },
]

export function AuditLogPage() {
  const [params, setParams] = useSearchParams()
  const page = Number(params.get("page") ?? 1)
  const q = params.get("q") ?? ""
  const filters = useUrlFilters(AUDIT_FILTERS)
  const [sort, setSort] = useUrlSort({ predicate: "Id", reverse: true })
  const pageSize = usePageSize()

  const query = useQuery({
    queryKey: ["audit-log", page, pageSize, sort, q, filters.search],
    queryFn: () => fetchGrid<AuditRow>("/api/audit-logs/grid", { page, pageSize, search: { Search: q || undefined, ...filters.search }, sort }),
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

  return (
    <>
      <PageHeader
        title={t("Audit log")}
        description={t("Sign-ins (failed ones too), password and two-step sign-in changes, and every data change in the back office. Submitted data itself is not stored.")}
      />
      <div className="mb-4">
        <FilterBar defs={AUDIT_FILTERS} filters={filters}>
          <SearchInput label={t("Search by email, path or note")} placeholder={t("Email, /api/…, note…")} value={q} onChange={(value) => update({ q: value, page: 1 })} />
        </FilterBar>
      </div>
      {query.error ? (
        <ErrorState error={query.error} />
      ) : (
        <DataTable
          caption={t("Audit log")}
          sort={sort}
          onSortChange={setSort}
          rows={query.data?.items}
          isLoading={query.isLoading}
          getRowKey={(r) => r.id}
          page={page}
          pageCount={query.data?.numberOfPages ?? 1}
          total={query.data?.totalRecord}
          onPageChange={(next) => update({ page: next })}
          empty={<EmptyState title={t("No entries")} description={t("Try other filters or clear the search.")} />}
          columns={[
            { key: "time", sortKey: "Id", header: t("Time"), className: "whitespace-nowrap text-muted-foreground", cell: (r) => formatDateTime(r.createdOn) },
            { key: "user", sortKey: "UserEmail", header: t("Done by"), cell: (r) => r.userEmail ?? <span className="text-muted-foreground">—</span> },
            {
              key: "action",
              header: t("Actions"),
              cell: (r) => (
                <div className="grid">
                  <span>{actionLabel(r)}</span>
                  {r.description ? <span className="text-xs text-muted-foreground">{t(r.description)}</span> : null}
                </div>
              ),
            },
            { key: "request", header: t("Request"), cell: (r) => (r.request ? <code className="font-mono text-xs">{r.request}</code> : null) },
            {
              key: "result",
              sortKey: "StatusCode",
              header: t("Result"),
              cell: (r) => (
                <StatusDot tone={failed(r) ? "red" : "green"}>
                  {failed(r) ? t("Failed") : t("Succeeded")}
                  {r.statusCode ? <span className="text-muted-foreground tabular-nums"> ({r.statusCode})</span> : null}
                </StatusDot>
              ),
            },
            { key: "ip", sortKey: "IpAddress", header: "IP", className: "font-mono text-xs text-muted-foreground", cell: (r) => r.ipAddress },
          ]}
        />
      )}
    </>
  )
}
