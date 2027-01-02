import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { AlertTriangleIcon, LockIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react"
import { useEffect, useMemo, useState, type FormEvent } from "react"
import { Link, useParams } from "react-router"
import { toast } from "sonner"
import { ApiError, api } from "@/lib/api"
import { ROLE_DESCRIPTION, ROLE_LABEL } from "@/lib/labels"
import { ConfirmAction } from "@/components/confirm"
import { DataTable } from "@/components/data-table"
import { CheckboxField, EmptyState, ErrorState, Field, PageHeader, Section } from "@/components/common"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { DialogForm, DialogLoading, DialogView, useRouteDialog } from "@/components/form-dialog"
import { t } from "@/lib/i18n"
import { Can, useSession } from "@/lib/session"

/* Staff roles and their permissions (api/roles). The admin role has every permission and is not editable. */

type RoleRow = { id: number; name: string; description: string | null; isSystem: boolean; isAdmin: boolean; userCount: number; permissionCount: number; canEdit: boolean }
type PermissionItem = { name: string; label: string; description: string | null }
type PermissionGroup = { name: string; permissions: PermissionItem[] }
type RoleForm = {
  id: number
  name: string
  description: string | null
  permissions: string[]
  isSystem?: boolean
  isAdmin?: boolean
  canEdit?: boolean
  userCount?: number
}

const roleLabel = (name: string) => ROLE_LABEL[name] ?? name
const roleDescription = (r: { name: string; description: string | null; isSystem?: boolean }) => (r.isSystem ? ROLE_DESCRIPTION[r.name] : undefined) ?? r.description

/** Every permission, by group (labels are Vietnamese keys, translated like other UI text). */
function usePermissionCatalog() {
  return useQuery({ queryKey: ["permission-catalog"], queryFn: () => api<PermissionGroup[]>("/api/roles/permissions"), staleTime: Infinity })
}

/** "x.view" is implied by "x.manage" (the server treats them the same way). */
const impliedBy = (name: string) => (name.endsWith(".view") ? name.slice(0, -5) + ".manage" : null)

export function RoleListPage() {
  const queryClient = useQueryClient()
  const roles = useQuery({ queryKey: ["staff-roles"], queryFn: () => api<RoleRow[]>("/api/roles/staff") })

  const remove = useMutation({
    mutationFn: (r: RoleRow) => api(`/api/roles/${r.id}`, { method: "DELETE" }),
    onSuccess: (_, r) => {
      toast.success(t("Role {0} deleted", [r.name]))
      queryClient.invalidateQueries({ queryKey: ["staff-roles"] })
      queryClient.invalidateQueries({ queryKey: ["roles"] })
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : String(error)),
  })

  return (
    <>
      <PageHeader
        title={t("Roles & permissions")}
        description={t("A role is a set of permissions; staff members get every permission of their roles. You can only grant permissions you hold yourself.")}
        actions={
          <Can permission="staff.manage">
            <Button render={<Link to="/roles/new" />}>
              <PlusIcon aria-hidden /> {t("Add role")}
            </Button>
          </Can>
        }
      />
      {roles.error ? (
        <ErrorState error={roles.error} />
      ) : (
        <DataTable
          caption={t("Role list")}
          rows={roles.data}
          isLoading={roles.isLoading}
          getRowKey={(r) => r.id}
          rowHref={(r) => `/roles/${r.id}`}
          empty={<EmptyState title={t("No roles yet")} />}
          columns={[
            {
              key: "name",
              header: t("Roles"),
              sortValue: (r) => roleLabel(r.name),
              cell: (r) => (
                <div className="grid">
                  <span className="flex items-center gap-2">
                    <Link to={`/roles/${r.id}`} className="font-medium hover:text-primary hover:underline">
                      {roleLabel(r.name)}
                    </Link>
                    {r.isSystem ? <Badge variant="outline">{t("System")}</Badge> : null}
                  </span>
                  {roleDescription(r) ? <span className="text-xs text-muted-foreground">{roleDescription(r)}</span> : null}
                </div>
              ),
            },
            {
              key: "permissions",
              header: t("Permissions"),
              sortValue: (r) => r.permissionCount,
              cell: (r) => (r.isAdmin ? t("Full access") : r.permissionCount === 0 ? <span className="text-muted-foreground">{t("No permissions")}</span> : t("{0} permissions", [r.permissionCount])),
            },
            { key: "users", header: t("Staff"), sortValue: (r) => r.userCount, className: "tabular-nums", cell: (r) => r.userCount },
            {
              key: "actions",
              header: <span className="sr-only">{t("Actions")}</span>,
              className: "w-24 text-right",
              cell: (r) => (
                <div className="flex justify-end gap-1">
                  <Button variant="ghost" size="icon-sm" aria-label={t("View {0}", [roleLabel(r.name)])} render={<Link to={`/roles/${r.id}`} />}>
                    {r.canEdit ? <PencilIcon /> : <LockIcon />}
                  </Button>
                  {r.isSystem || !r.canEdit ? null : (
                    <Can permission="staff.manage">
                      <ConfirmAction
                        trigger={
                          <Button variant="ghost" size="icon-sm" aria-label={t("Delete {0}", [r.name])} className="text-destructive hover:text-destructive">
                            <Trash2Icon />
                          </Button>
                        }
                        title={t("Delete role {0}?", [r.name])}
                        description={r.userCount > 0 ? t("{0} staff members have this role: remove it from them first.", [r.userCount]) : t("The role will be deleted permanently.")}
                        confirmLabel={t("Delete role")}
                        onConfirm={() => remove.mutateAsync(r)}
                      />
                    </Can>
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

const EMPTY: RoleForm = { id: 0, name: "", description: null, permissions: [] }

export function RoleFormPage() {
  const { id } = useParams()
  const isNew = !id || id === "new"
  const { close } = useRouteDialog()
  const queryClient = useQueryClient()
  const session = useSession()
  const catalog = usePermissionCatalog()
  const detail = useQuery({ queryKey: ["staff-role", id], queryFn: () => api<RoleForm>(`/api/roles/${id}`), enabled: !isNew })
  const [form, setForm] = useState<RoleForm>(EMPTY)
  const [errors, setErrors] = useState<Record<string, string>>({})

  useEffect(() => {
    if (detail.data) setForm({ ...EMPTY, ...detail.data })
  }, [detail.data])

  const canManage = session.isAdmin || session.permissions.includes("staff.manage")
  const readOnly = !canManage || (!isNew && (form.isAdmin || form.canEdit === false))
  // A staff member who is not an admin grants only what they hold themselves.
  const mayGrant = (name: string) => session.isAdmin || session.permissions.includes(name)
  const granted = useMemo(() => new Set(form.permissions), [form.permissions])

  const toggle = (name: string, checked: boolean) => {
    setForm((f) => {
      const next = new Set(f.permissions)
      if (checked) {
        next.add(name)
        // Managing an area includes seeing it.
        if (name.endsWith(".manage")) next.add(name.slice(0, -7) + ".view")
      } else {
        next.delete(name)
      }
      return { ...f, permissions: [...next] }
    })
  }

  const save = useMutation({
    mutationFn: () => (isNew ? api("/api/roles", { method: "POST", json: form }) : api(`/api/roles/${form.id}`, { method: "PUT", json: form })),
    onSuccess: () => {
      toast.success(isNew ? t("Role {0} created", [form.name]) : t("Role {0} saved", [form.name]))
      queryClient.invalidateQueries({ queryKey: ["staff-roles"] })
      queryClient.invalidateQueries({ queryKey: ["staff-role", id] })
      queryClient.invalidateQueries({ queryKey: ["roles"] })
      close()
    },
    onError: (error) => {
      if (error instanceof ApiError) setErrors({ form: error.message })
    },
  })

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const next: Record<string, string> = {}
    if (!form.name.trim()) next.name = t("Enter a role name.")
    setErrors(next)
    if (!Object.keys(next).length) save.mutate()
  }

  if (!isNew && !detail.data) return <DialogLoading title={t("Roles")} error={detail.error} />

  const notice = form.isAdmin
    ? t("Administrators always have every permission, including ones added later. This role cannot be edited.")
    : !isNew && form.canEdit === false
      ? t("This role has permissions you don't have, so you can only view it.")
      : !canManage
        ? t("You can only view roles.")
        : null

  const title = isNew ? t("Add role") : roleLabel(form.name)
  const description = !isNew ? t("{0} staff members have this role. Permission changes apply to them right away.", [form.userCount ?? 0]) : undefined
  const body = (
    <>
      {errors.form ? (
        <Alert variant="destructive" className="mb-4">
          <AlertTriangleIcon />
          <AlertDescription>{errors.form}</AlertDescription>
        </Alert>
      ) : null}
      {notice ? (
        <Alert className="mb-4">
          <LockIcon />
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      ) : null}
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <Section title={t("Role details")}>
          <Field label={t("Role name")} htmlFor="name" required error={errors.name} hint={form.isSystem ? t("System roles cannot be renamed.") : undefined}>
            <Input id="name" value={form.isSystem ? roleLabel(form.name) : form.name} disabled={readOnly || form.isSystem} aria-invalid={!!errors.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
          </Field>
          <Field label={t("Description")} htmlFor="description">
            <Textarea id="description" rows={3} value={form.description ?? ""} disabled={readOnly} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value || null }))} />
          </Field>
          <p className="text-sm text-muted-foreground">{t("{0} permissions selected.", [form.isAdmin ? catalog.data?.reduce((n, g) => n + g.permissions.length, 0) ?? 0 : form.permissions.length])}</p>
        </Section>
        <div className="grid gap-4">
          {catalog.error ? <ErrorState error={catalog.error} /> : null}
          {catalog.data?.map((group) => (
            <Section key={group.name} title={t(group.name)}>
              <div className="grid gap-2">
                {group.permissions.map((p) => {
                  const implied = impliedBy(p.name)
                  const lockedByManage = !!implied && granted.has(implied)
                  const checked = form.isAdmin || granted.has(p.name) || lockedByManage
                  const disabled = readOnly || lockedByManage || (!checked && !mayGrant(p.name))
                  return (
                    <div key={p.name} className="grid gap-0.5">
                      <CheckboxField
                        label={
                          <span className="flex flex-wrap items-center gap-2">
                            {t(p.label)}
                            {!readOnly && !checked && !mayGrant(p.name) ? <LockIcon className="size-3.5 text-muted-foreground" aria-label={t("You do not have this permission")} /> : null}
                          </span>
                        }
                        checked={checked}
                        disabled={disabled}
                        onCheckedChange={(value) => toggle(p.name, value)}
                      />
                      <span className="pl-6 font-mono text-xs text-muted-foreground">{p.name}</span>
                    </div>
                  )
                })}
              </div>
            </Section>
          ))}
        </div>
      </div>
    </>
  )

  return readOnly ? (
    <DialogView title={title} description={description}>
      {body}
    </DialogView>
  ) : (
    <DialogForm title={title} description={description} onSubmit={submit} submitting={save.isPending} submitLabel={isNew ? t("Create role") : t("Save changes")}>
      {body}
    </DialogForm>
  )
}
