import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { AlertTriangleIcon, LogOutIcon, MailIcon } from "lucide-react"
import { useEffect, useState, type FormEvent } from "react"
import { toast } from "sonner"
import { ApiError, api } from "@/lib/api"
import { formatDateTime } from "@/lib/format"
import { useAccountEmailToast } from "@/lib/emails"
import { portalPasswordProblem } from "@/lib/password"
import { t, translateMessage } from "@/lib/i18n"
import { ConfirmAction } from "@/components/confirm"
import { Field, Section, SwitchField } from "@/components/common"
import { DialogForm, DialogLoading, DialogView, useRouteDialog } from "@/components/form-dialog"
import { StatusDot } from "@/components/status"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

/*
  Accounts of the storefront portals (seller portal /vendor, shipper portal /shipper). They never sign in to this admin:
  the store creates them, sets or emails the password (the link opens the portal's reset page) and can lock them.
  Endpoints: api/shippers, api/vendor-accounts (same shape, PortalAccountForm on the server).
*/

export type PortalAccount = {
  id: number
  fullName: string
  email: string
  phoneNumber: string | null
  password: string | null
  sendInvite: boolean
  isActive: boolean
  vendorId: number | null
  lastSignedInOn?: string | null
  isPendingInvite?: boolean
  createdOn?: string
}

/** A row of a portal account list. */
export type PortalAccountRow = {
  id: number
  email: string
  fullName: string
  phoneNumber: string | null
  isActive: boolean
  createdOn: string
  lastSignedInOn: string | null
  isPendingInvite: boolean
}

const EMPTY: PortalAccount = { id: 0, fullName: "", email: "", phoneNumber: null, password: null, sendInvite: true, isActive: true, vendorId: null }

const showError = (error: unknown) => toast.error(error instanceof Error ? error.message : String(error))

/** Status of a portal account: waiting for its password, active or locked. */
export function PortalAccountStatus({ account }: { account: Pick<PortalAccountRow, "isActive" | "isPendingInvite"> }) {
  if (!account.isActive) return <StatusDot tone="grey">{t("Disabled")}</StatusDot>
  if (account.isPendingInvite) return <StatusDot tone="amber">{t("Invitation pending")}</StatusDot>
  return <StatusDot tone="green">{t("Active")}</StatusDot>
}

/**
 * Add / edit dialog of a portal account (route dialog). `endpoint` is the collection URL (POST) and `endpoint/{id}` the
 * account; `vendorId` ties a new seller account to its vendor; `invalidate` lists the query keys to refresh after saving.
 */
export function PortalAccountFormPage({
  id,
  endpoint,
  canManage,
  vendorId,
  invalidate,
  titles,
  portalNote,
}: {
  id: string | undefined
  endpoint: string
  canManage: boolean
  vendorId?: number
  invalidate: unknown[][]
  titles: { create: string; edit: string }
  /** Shown under the account section title: where the account signs in. */
  portalNote: string
}) {
  const isNew = !id || id === "new"
  const { close } = useRouteDialog()
  const queryClient = useQueryClient()
  const emailToast = useAccountEmailToast()
  const detail = useQuery({ queryKey: ["portal-account", endpoint, id], queryFn: () => api<PortalAccount>(`${endpoint}/${id}`), enabled: !isNew })
  const [form, setForm] = useState<PortalAccount>({ ...EMPTY, vendorId: vendorId ?? null })
  const [errors, setErrors] = useState<Record<string, string>>({})

  useEffect(() => {
    if (detail.data) setForm({ ...EMPTY, ...detail.data, password: null, sendInvite: false })
  }, [detail.data])

  const set = <K extends keyof PortalAccount>(key: K, value: PortalAccount[K]) => setForm((f) => ({ ...f, [key]: value }))
  const readOnly = !canManage
  const refresh = () => {
    for (const key of invalidate) queryClient.invalidateQueries({ queryKey: key })
    queryClient.invalidateQueries({ queryKey: ["portal-account", endpoint, id] })
  }

  const save = useMutation({
    mutationFn: () =>
      isNew
        ? api<{ id: number; warning: string | null; emailJobId: number | null }>(endpoint, { method: "POST", json: { ...form, password: form.sendInvite ? null : form.password } })
        : api(`${endpoint}/${form.id}`, { method: "PUT", json: form }),
    onSuccess: (result) => {
      const created = isNew ? (result as { warning: string | null; emailJobId: number | null }) : null
      if (created?.warning) toast.warning(translateMessage(created.warning))
      else if (isNew && form.sendInvite) emailToast(created?.emailJobId, { queued: t("Account created; the invitation to {0} is queued", [form.email]), sent: t("Account created and invitation sent to {0}", [form.email]) })
      else toast.success(isNew ? t("Created the account {0}", [form.email]) : t("Saved the account {0}", [form.email]))
      refresh()
      close()
    },
    onError: (error) => {
      if (error instanceof ApiError) setErrors({ form: error.message })
      else showError(error)
    },
  })

  const signOut = useMutation({
    mutationFn: () => api(`${endpoint}/${form.id}/sign-out`, { method: "POST" }),
    onSuccess: () => toast.success(t("{0} has been signed out on every device.", [form.fullName])),
    onError: showError,
  })

  const sendReset = useMutation({
    mutationFn: () => api<{ emailJobId: number | null }>(`${endpoint}/${form.id}/password-reset`, { method: "POST" }),
    onSuccess: ({ emailJobId }) =>
      emailToast(
        emailJobId,
        form.isPendingInvite
          ? { queued: t("The invitation to {0} is queued again", [form.email]), sent: t("Invitation sent again to {0}", [form.email]) }
          : { queued: t("The password reset email to {0} is queued", [form.email]), sent: t("Password reset email sent to {0}", [form.email]) },
      ),
    onError: showError,
  })

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const next: Record<string, string> = {}
    if (!form.fullName.trim()) next.fullName = t("Enter the full name.")
    if (!/^\S+@\S+\.\S+$/.test(form.email)) next.email = t("Invalid email.")
    const password = form.password ?? ""
    if ((isNew && !form.sendInvite) || password) {
      const problem = portalPasswordProblem(password)
      if (problem) next.password = problem
    }
    setErrors(next)
    if (!Object.keys(next).length) save.mutate()
  }

  if (!isNew && !detail.data) return <DialogLoading title={titles.edit} error={detail.error} />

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
          description={t("Every session of this account ends; the user has to sign in again.")}
          confirmLabel={t("Sign out everywhere")}
          onConfirm={() => signOut.mutateAsync()}
        />
        {form.isActive ? (
          <Button type="button" variant="outline" disabled={sendReset.isPending} onClick={() => sendReset.mutate()}>
            <MailIcon aria-hidden /> {form.isPendingInvite ? t("Resend invitation") : t("Send password reset email")}
          </Button>
        ) : null}
      </>
    )

  const body = (
    <div className="grid gap-6">
      {errors.form ? (
        <Alert variant="destructive">
          <AlertTriangleIcon />
          <AlertDescription>{errors.form}</AlertDescription>
        </Alert>
      ) : null}
      <Section title={t("Account information")} description={portalNote}>
        <Field label={t("Full name")} htmlFor="fullName" required error={errors.fullName}>
          <Input id="fullName" value={form.fullName} disabled={readOnly} aria-invalid={!!errors.fullName} onChange={(e) => set("fullName", e.target.value)} />
        </Field>
        <Field label="Email" htmlFor="email" required error={errors.email} hint={t("Used to sign in.")}>
          <Input id="email" type="email" value={form.email} disabled={readOnly} aria-invalid={!!errors.email} onChange={(e) => set("email", e.target.value)} />
        </Field>
        <Field label={t("Phone number")} htmlFor="phone">
          <Input id="phone" type="tel" value={form.phoneNumber ?? ""} disabled={readOnly} onChange={(e) => set("phoneNumber", e.target.value || null)} />
        </Field>
        {isNew ? (
          <SwitchField
            id="sendInvite"
            label={t("Send an email invitation")}
            description={t("The user gets an email with a link to set their own password (valid for one day). Turn off to set the password here.")}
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
          description={t("Turn off to lock the account: it cannot sign in and loses access to data right away.")}
          checked={form.isActive}
          onCheckedChange={(checked) => !readOnly && set("isActive", checked)}
        />
      </Section>
      {isNew ? null : (
        <Section title={t("Sign in")}>
          <Field label={t("Last sign-in")}>
            <div className="flex min-h-8 items-center">{form.lastSignedInOn ? formatDateTime(form.lastSignedInOn) : t("Never signed in")}</div>
          </Field>
          <Field label={t("Status")}>
            <div className="flex min-h-8 items-center">
              <PortalAccountStatus account={{ isActive: form.isActive, isPendingInvite: !!form.isPendingInvite }} />
            </div>
          </Field>
        </Section>
      )}
    </div>
  )

  if (readOnly) {
    return <DialogView title={form.fullName}>{body}</DialogView>
  }

  return (
    <DialogForm
      title={isNew ? titles.create : form.fullName || titles.edit}
      onSubmit={submit}
      submitting={save.isPending}
      submitLabel={isNew ? (form.sendInvite ? t("Create and send invitation") : t("Create account")) : t("Save changes")}
      extra={actions}
    >
      {body}
    </DialogForm>
  )
}
