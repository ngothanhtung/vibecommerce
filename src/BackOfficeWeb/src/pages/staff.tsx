import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { AlertTriangleIcon, KeyRoundIcon, LockIcon, LogOutIcon, MailIcon, PencilIcon, PlusIcon, ShieldCheckIcon, ShieldOffIcon, Trash2Icon } from "lucide-react"
import { useEffect, useState, type FormEvent } from "react"
import { Link, useParams, useSearchParams } from "react-router"
import { toast } from "sonner"
import { ApiError, api, fetchGrid } from "@/lib/api"
import { formatDate, formatDateTime } from "@/lib/format"
import { ROLE_DESCRIPTION, ROLE_LABEL } from "@/lib/labels"
import { ConfirmAction } from "@/components/confirm"
import { DataTable, useUrlSort } from "@/components/data-table"
import { CheckboxField, EmptyState, ErrorState, Field, PageHeader, Section, SwitchField } from "@/components/common"
import { FilterBar, SearchInput } from "@/components/data-filter"
import { useUrlFilters, type FilterDef } from "@/lib/filters"
import { FlagDot, StatusDot } from "@/components/status"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { FieldError } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { DialogForm, DialogLoading, DialogView, useRouteDialog } from "@/components/form-dialog"
import { NumberInput } from "@/components/number-input"
import { useAccountEmailToast } from "@/lib/emails"
import { staffPasswordProblem } from "@/lib/password"
import { usePageSize } from "@/lib/ui-store"
import { t, translateMessage } from "@/lib/i18n"
import { Can, useCan } from "@/lib/session"

/* Back-office staff accounts (api/staff). Customers are on /customers; the two never share an account. */

type StaffRow = {
  id: number
  email: string
  fullName: string
  createdOn: string
  roles: string[]
  isActive: boolean
  isCurrentUser: boolean
  lastSignedInOn: string | null
  twoFactorEnabled: boolean
  isPendingInvite: boolean
  /** False: holds permissions the signed-in user lacks (read only for them). */
  canEdit: boolean
}
type Role = { id: number; name: string }
/** Staff role for the form: `canAssign` false = grants more than the signed-in user holds. */
type AssignableRole = { id: number; name: string; description: string | null; isAdmin: boolean; canAssign: boolean }
type StaffForm = {
  id: number
  fullName: string
  email: string
  phoneNumber: string | null
  password: string | null
  sendInvite: boolean
  roleIds: number[]
  isActive: boolean
  isCurrentUser?: boolean
  canEdit?: boolean
  lastSignedInOn?: string | null
  twoFactorEnabled?: boolean
  isPendingInvite?: boolean
}

/** Staff roles the form offers, with which ones the signed-in user may assign. */
function useAssignableRoles() {
  return useQuery({ queryKey: ["roles", "assignable"], queryFn: () => api<AssignableRole[]>("/api/roles/assignable") })
}

const roleLabel = (name: string) => ROLE_LABEL[name] ?? name

/** Filters of the staff list (server-side, see StaffGridFilter). */
const STAFF_FILTERS: FilterDef[] = [
  {
    key: "role",
    field: "RoleIds",
    label: t("Roles"),
    type: "multi",
    numeric: true,
    load: async () => (await api<Role[]>("/api/roles?scope=2")).map((r) => ({ value: String(r.id), label: roleLabel(r.name) })),
  },
  {
    key: "status",
    field: "Status",
    label: t("Status"),
    type: "multi",
    options: [
      { value: "active", label: t("Active") },
      { value: "inactive", label: t("Disabled") },
    ],
  },
  { key: "created", field: "Created", label: t("Created"), type: "date" },
]

export function StaffListPage() {
  const queryClient = useQueryClient()
  const canManage = useCan()("staff.manage")
  const [params, setParams] = useSearchParams()
  const page = Number(params.get("page") ?? 1)
  const q = params.get("q") ?? ""
  const filters = useUrlFilters(STAFF_FILTERS)
  const [sort, setSort] = useUrlSort({ predicate: "FullName", reverse: false })
  const pageSize = usePageSize()

  const query = useQuery({
    queryKey: ["staff", page, pageSize, sort, q, filters.search],
    queryFn: () =>
      fetchGrid<StaffRow>("/api/staff/grid", {
        page,
        pageSize,
        search: { Search: q || undefined, ...filters.search },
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
    mutationFn: (u: StaffRow) => api(`/api/staff/${u.id}`, { method: "DELETE" }),
    onSuccess: (_, u) => {
      toast.success(t("Deleted the account {0}", [u.email]))
      queryClient.invalidateQueries({ queryKey: ["staff"] })
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : String(error)),
  })

  return (
    <>
      <PageHeader
        title={t("Staff")}
        description={t("Accounts that sign in to the admin. Staff cannot sign in to the store, and customers cannot sign in to the admin.")}
        actions={
          <Can permission="staff.manage">
            <Button variant="outline" render={<Link to="/staff/security-settings" />}>
              <ShieldCheckIcon aria-hidden /> {t("Security settings")}
            </Button>
            <Button render={<Link to="/staff/new" />}>
              <PlusIcon aria-hidden /> {t("Add staff member")}
            </Button>
          </Can>
        }
      />
      <div className="mb-4">
        <FilterBar defs={STAFF_FILTERS} filters={filters}>
          <SearchInput label={t("Search by name or email")} placeholder={t("Name or email…")} value={q} onChange={(value) => update({ q: value, page: 1 })} />
        </FilterBar>
      </div>
      {query.error ? (
        <ErrorState error={query.error} />
      ) : (
        <DataTable
          caption={t("Staff list")}
          sort={sort}
          onSortChange={setSort}
          rows={query.data?.items}
          isLoading={query.isLoading}
          getRowKey={(u) => u.id}
          rowHref={(u) => `/staff/${u.id}`}
          page={page}
          pageCount={query.data?.numberOfPages ?? 1}
          total={query.data?.totalRecord}
          onPageChange={(next) => update({ page: next })}
          empty={<EmptyState title={t("No matching staff")} description={t("Try other filters or clear the search.")} />}
          columns={[
            {
              key: "name", sortKey: "FullName",
              header: t("Full name"),
              cell: (u) => (
                <div className="grid">
                  <span className="flex items-center gap-2">
                    <Link to={`/staff/${u.id}`} className="font-medium hover:text-primary hover:underline">
                      {u.fullName}
                    </Link>
                    {u.isCurrentUser ? <Badge variant="outline">{t("You")}</Badge> : null}
                  </span>
                  <span className="text-xs text-muted-foreground">{u.email}</span>
                </div>
              ),
            },
            {
              key: "roles",
              header: t("Roles"),
              cell: (u) => (
                <div className="flex flex-wrap gap-1">
                  {u.roles.map((r) => (
                    <Badge key={r} variant="secondary">{roleLabel(r)}</Badge>
                  ))}
                </div>
              ),
            },
            {
              key: "status",
              sortKey: "IsActive",
              header: t("Status"),
              cell: (u) =>
                u.isActive && u.isPendingInvite ? (
                  <StatusDot tone="amber">{t("Invitation pending")}</StatusDot>
                ) : (
                  <FlagDot on={u.isActive} onLabel={t("Active")} offLabel={t("Disabled")} />
                ),
            },
            { key: "2fa", sortKey: "TwoFactorEnabled", header: t("Two-step sign-in"), cell: (u) => <FlagDot on={u.twoFactorEnabled} onLabel={t("On")} offLabel={t("Off")} /> },
            {
              key: "lastSignedIn",
              sortKey: "LastSignedInOn",
              header: t("Last sign-in"),
              className: "text-muted-foreground",
              cell: (u) => (u.lastSignedInOn ? formatDateTime(u.lastSignedInOn) : t("Never signed in")),
            },
            { key: "created", sortKey: "CreatedOn", header: t("Created"), className: "text-muted-foreground", cell: (u) => formatDate(u.createdOn) },
            {
              key: "actions",
              header: <span className="sr-only">{t("Actions")}</span>,
              className: "w-24 text-right",
              cell: (u) => (
                <div className="flex justify-end gap-1">
                  <Button variant="ghost" size="icon-sm" aria-label={t("Edit {0}", [u.fullName])} render={<Link to={`/staff/${u.id}`} />}>
                    {u.canEdit ? <PencilIcon /> : <LockIcon />}
                  </Button>
                  {u.isCurrentUser || !u.canEdit || !canManage ? null : (
                    <ConfirmAction
                      trigger={
                        <Button variant="ghost" size="icon-sm" aria-label={t("Delete {0}", [u.fullName])} className="text-destructive hover:text-destructive">
                          <Trash2Icon />
                        </Button>
                      }
                      title={t("Delete the account {0}?", [u.email])}
                      description={t("This person will no longer be able to sign in to the admin and is signed out within a minute.")}
                      confirmLabel={t("Delete account")}
                      onConfirm={() => remove.mutateAsync(u)}
                    />
                  )}
                </div>
              ),
            },
          ]}
        />
      )}
    </>
  )
}

const EMPTY: StaffForm = { id: 0, fullName: "", email: "", phoneNumber: null, password: null, sendInvite: true, roleIds: [], isActive: true }

const showError = (error: unknown) => toast.error(error instanceof Error ? error.message : String(error))

export function StaffFormPage() {
  const { id } = useParams()
  const isNew = !id || id === "new"
  const { close } = useRouteDialog()
  const queryClient = useQueryClient()
  const emailToast = useAccountEmailToast()
  const canManage = useCan()("staff.manage")
  const roles = useAssignableRoles()
  const detail = useQuery({ queryKey: ["staff-member", id], queryFn: () => api<StaffForm>(`/api/staff/${id}`), enabled: !isNew })
  const [form, setForm] = useState<StaffForm>(EMPTY)
  const [errors, setErrors] = useState<Record<string, string>>({})

  useEffect(() => {
    if (detail.data) setForm({ ...EMPTY, ...detail.data, password: null, sendInvite: false })
  }, [detail.data])

  const set = <K extends keyof StaffForm>(key: K, value: StaffForm[K]) => setForm((f) => ({ ...f, [key]: value }))
  const readOnly = !canManage || form.canEdit === false
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["staff"] })
    queryClient.invalidateQueries({ queryKey: ["staff-member", id] })
  }

  const save = useMutation({
    mutationFn: () =>
      isNew
        ? api<{ id: number; warning: string | null; emailJobId: number | null }>("/api/staff", { method: "POST", json: { ...form, password: form.sendInvite ? null : form.password } })
        : api<{ id: number; warning: string | null; emailJobId: number | null } | undefined>(`/api/staff/${form.id}`, { method: "PUT", json: form }),
    onSuccess: (created) => {
      if (isNew && created?.warning) toast.warning(translateMessage(created.warning))
      else if (isNew && form.sendInvite) emailToast(created?.emailJobId, { queued: t("Account created; the invitation to {0} is queued", [form.email]), sent: t("Account created and invitation sent to {0}", [form.email]) })
      else toast.success(isNew ? t("Created the account {0}", [form.email]) : t("Saved the account {0}", [form.email]))
      refresh()
      close()
    },
    onError: (error) => {
      if (error instanceof ApiError) setErrors({ form: error.message })
    },
  })

  const signOut = useMutation({
    mutationFn: () => api(`/api/staff/${form.id}/sign-out`, { method: "POST" }),
    onSuccess: () => toast.success(t("{0} will be signed out of every device within a minute.", [form.fullName])),
    onError: showError,
  })

  const sendReset = useMutation({
    mutationFn: () => api<{ emailJobId: number | null }>(`/api/staff/${form.id}/password-reset`, { method: "POST" }),
    onSuccess: ({ emailJobId }) =>
      emailToast(
        emailJobId,
        form.isPendingInvite
          ? { queued: t("The invitation to {0} is queued again", [form.email]), sent: t("Invitation sent again to {0}", [form.email]) }
          : { queued: t("The password reset email to {0} is queued", [form.email]), sent: t("Password reset email sent to {0}", [form.email]) },
      ),
    onError: showError,
  })

  const resetTwoFactor = useMutation({
    mutationFn: () => api(`/api/staff/${form.id}/two-factor/reset`, { method: "POST" }),
    onSuccess: () => {
      toast.success(t("Two-step sign-in turned off for {0}", [form.fullName]))
      refresh()
    },
    onError: showError,
  })

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const next: Record<string, string> = {}
    if (!form.fullName.trim()) next.fullName = t("Enter the full name.")
    if (!/^\S+@\S+\.\S+$/.test(form.email)) next.email = t("Invalid email.")
    const password = form.password ?? ""
    if ((isNew && !form.sendInvite) || password) {
      const problem = staffPasswordProblem(password)
      if (problem) next.password = problem
    }
    if (!form.roleIds.length) next.roles = t("Choose at least one role.")
    setErrors(next)
    if (!Object.keys(next).length) save.mutate()
  }
  if (!isNew && !detail.data) return <DialogLoading title={t("Edit staff member")} error={detail.error} />

  const actions =
    isNew || readOnly ? undefined : (
      <>
        <ConfirmAction
          trigger={
            <Button type="button" variant="outline">
              <LogOutIcon aria-hidden /> {t("Sign out everywhere")}
            </Button>
          }
          title={t("Sign {0} out of every device?", [form.fullName])}
          description={t("Every session of this account ends within a minute; the user has to sign in again.")}
          confirmLabel={t("Sign out everywhere")}
          onConfirm={() => signOut.mutateAsync()}
        />
        {form.isActive ? (
          <Button type="button" variant="outline" disabled={sendReset.isPending} onClick={() => sendReset.mutate()}>
            <MailIcon aria-hidden /> {form.isPendingInvite ? t("Resend invitation") : t("Send password reset email")}
          </Button>
        ) : null}
        {form.twoFactorEnabled ? (
          <ConfirmAction
            trigger={
              <Button type="button" variant="outline">
                <ShieldOffIcon aria-hidden /> {t("Turn off two-step sign-in")}
              </Button>
            }
            title={t("Turn off two-step sign-in for {0}?", [form.fullName])}
            description={t("Use this when a staff member lost their phone. They sign in with their password and should turn two-step sign-in on again right away.")}
            confirmLabel={t("Turn off two-step sign-in")}
            onConfirm={() => resetTwoFactor.mutateAsync()}
          />
        ) : null}
      </>
    )

  const body = (
    <>
      {errors.form ? (
        <Alert variant="destructive" className="mb-4">
          <AlertTriangleIcon />
          <AlertDescription>{errors.form}</AlertDescription>
        </Alert>
      ) : null}
      {form.canEdit === false ? (
        <Alert className="mb-4">
          <LockIcon />
          <AlertDescription>{t("This staff member has permissions you don't have, so you can only view their account.")}</AlertDescription>
        </Alert>
      ) : null}
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="grid gap-6">
          <Section title={t("Account information")}>
            <Field label={t("Full name")} htmlFor="fullName" required error={errors.fullName}>
              <Input id="fullName" value={form.fullName} disabled={readOnly} aria-invalid={!!errors.fullName} onChange={(e) => set("fullName", e.target.value)} />
            </Field>
            <Field label="Email" htmlFor="email" required error={errors.email}>
              <Input id="email" type="email" value={form.email} disabled={readOnly} aria-invalid={!!errors.email} onChange={(e) => set("email", e.target.value)} />
            </Field>
            <Field label={t("Phone number")} htmlFor="phone">
              <Input id="phone" type="tel" value={form.phoneNumber ?? ""} disabled={readOnly} onChange={(e) => set("phoneNumber", e.target.value || null)} />
            </Field>
            {isNew ? (
              <SwitchField
                id="sendInvite"
                label={t("Send an email invitation")}
                description={t("The staff member gets an email with a link to set their own password (valid for one day). Turn off to set the password here.")}
                checked={form.sendInvite}
                onCheckedChange={(checked) => set("sendInvite", checked)}
              />
            ) : null}
            {readOnly || (isNew && form.sendInvite) ? null : (
              <Field
                label={isNew ? t("Password") : t("New password")}
                htmlFor="password"
                required={isNew}
                error={errors.password}
                hint={isNew ? t("At least 8 characters, with letters and digits.") : t("Leave empty to keep it. Changing the password signs out other sessions.")}
              >
                <Input id="password" type="password" autoComplete="new-password" value={form.password ?? ""} onChange={(e) => set("password", e.target.value || null)} />
              </Field>
            )}
            <SwitchField
              id="isActive"
              label={t("Active")}
              description={form.isCurrentUser ? t("You cannot disable your own account.") : t("Turn off to disable the account: it cannot sign in, and open sessions end within a minute.")}
              checked={form.isActive}
              onCheckedChange={(checked) => !form.isCurrentUser && !readOnly && set("isActive", checked)}
            />
          </Section>
          {isNew ? null : (
            <Section title={t("Security")}>
              <Field label={t("Two-step sign-in")}>
                <div className="flex min-h-8 items-center">
                  <FlagDot on={!!form.twoFactorEnabled} onLabel={t("Enabled")} offLabel={t("Not enabled")} />
                </div>
              </Field>
              <Field label={t("Last sign-in")}>
                <div className="flex min-h-8 items-center">{form.lastSignedInOn ? formatDateTime(form.lastSignedInOn) : t("Never signed in")}</div>
              </Field>
              {form.isPendingInvite ? (
                <Field label={t("Password")}>
                  <div className="flex min-h-8 items-center">
                    <StatusDot tone="amber">{t("Invitation pending")}</StatusDot>
                  </div>
                </Field>
              ) : null}
            </Section>
          )}
        </div>
        <Section title={t("Roles")} description={t("Roles decide what a staff member can do in the admin.")}>
          <div className="grid gap-2">
            {roles.data?.map((r) => {
              const checked = form.roleIds.includes(r.id)
              const locked = !r.canAssign
              return (
                <div key={r.id} className="grid gap-0.5">
                  <CheckboxField
                    label={
                      <span className="flex items-center gap-2">
                        {roleLabel(r.name)}
                        {locked && !readOnly ? <KeyRoundIcon className="size-3.5 text-muted-foreground" aria-label={t("This role has permissions you don't have")} /> : null}
                      </span>
                    }
                    checked={checked}
                    disabled={readOnly || locked}
                    onCheckedChange={(value) => set("roleIds", value ? [...form.roleIds, r.id] : form.roleIds.filter((x) => x !== r.id))}
                  />
                  {ROLE_DESCRIPTION[r.name] ?? r.description ? <span className="pl-6 text-xs text-muted-foreground">{ROLE_DESCRIPTION[r.name] ?? r.description}</span> : null}
                </div>
              )
            })}
          </div>
          {errors.roles ? <FieldError>{errors.roles}</FieldError> : null}
          <Link to="/roles" className="text-sm text-primary underline-offset-4 hover:underline">
            {t("See the permissions of each role")}
          </Link>
        </Section>
      </div>
    </>
  )

  if (readOnly) {
    return (
      <DialogView title={form.fullName} actions={actions}>
        {body}
      </DialogView>
    )
  }

  return (
    <DialogForm
      title={isNew ? t("Add staff member") : form.fullName}
      onSubmit={submit}
      submitting={save.isPending}
      submitLabel={isNew ? (form.sendInvite ? t("Create and send invitation") : t("Create account")) : t("Save changes")}
      extra={actions}
    >
      {body}
    </DialogForm>
  )
}

type SecuritySettings = { requireStaffTwoFactor: boolean; auditLogRetentionDays: number }

/** Back-office security settings (api/security/settings): two-step sign-in for every staff member, audit log retention. */
export function SecuritySettingsPage() {
  const { close } = useRouteDialog()
  const queryClient = useQueryClient()
  const settings = useQuery({ queryKey: ["security-settings"], queryFn: () => api<SecuritySettings>("/api/security/settings") })
  const [form, setForm] = useState<SecuritySettings | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (settings.data) setForm(settings.data)
  }, [settings.data])

  const save = useMutation({
    mutationFn: (value: SecuritySettings) => api("/api/security/settings", { method: "PUT", json: value }),
    onSuccess: () => {
      toast.success(t("Security settings saved"))
      queryClient.invalidateQueries({ queryKey: ["security-settings"] })
      queryClient.invalidateQueries({ queryKey: ["session"] })
      close()
    },
    onError: (e) => setError(e instanceof Error ? e.message : String(e)),
  })

  if (!form) return <DialogLoading title={t("Security settings")} error={settings.error} />

  return (
    <DialogForm
      title={t("Security settings")}
      onSubmit={(event) => {
        event.preventDefault()
        if (form.auditLogRetentionDays < 30 || form.auditLogRetentionDays > 3650) return setError(t("The audit log must be kept between 30 and 3650 days."))
        save.mutate(form)
      }}
      submitting={save.isPending}
    >
      {error ? (
        <Alert variant="destructive" className="mb-4">
          <AlertTriangleIcon />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <Section title={t("Sign in")}>
        <SwitchField
          id="requireStaffTwoFactor"
          label={t("Require two-step sign-in")}
          description={t("Staff without two-step sign-in must turn it on when they open the back office before they can use anything else. Turn it on for yourself first.")}
          checked={form.requireStaffTwoFactor}
          onCheckedChange={(checked) => setForm({ ...form, requireStaffTwoFactor: checked })}
        />
      </Section>
      <Section title={t("Audit log")} className="mt-4">
        <Field label={t("Keep for (days)")} htmlFor="retention" hint={t("Older entries are deleted automatically (30–3650 days).")}>
          <NumberInput id="retention" decimals={0} value={form.auditLogRetentionDays} onValueChange={(value) => setForm({ ...form, auditLogRetentionDays: value ?? 0 })} />
        </Field>
      </Section>
    </DialogForm>
  )
}
