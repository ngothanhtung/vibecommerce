import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { AlertTriangleIcon, MailsIcon } from "lucide-react"
import { useState } from "react"
import { Link } from "react-router"
import { toast } from "sonner"
import { api } from "@/lib/api"
import { emailType } from "@/lib/emails"
import { t } from "@/lib/i18n"
import { Can } from "@/lib/session"
import { CheckboxField, ErrorState, Field, PageHeader, Section, SwitchField } from "@/components/common"
import { NumberInput } from "@/components/number-input"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"

type EmailSettings = {
  smtpServer: string | null
  smtpPort: number
  smtpUsername: string | null
  hasPassword: boolean
  smtpAllowInsecure: boolean
  smtpFromAddress: string | null
  smtpFromName: string | null
  smtpReplyTo: string | null
  /** The saved settings are enough to send. */
  isComplete: boolean
}

type EmailForm = {
  smtpServer: string
  smtpPort: number | null
  smtpUsername: string
  smtpPassword: string
  smtpAllowInsecure: boolean
  smtpFromAddress: string
  smtpFromName: string
  smtpReplyTo: string
}

const toForm = (settings: EmailSettings): EmailForm => ({
  smtpServer: settings.smtpServer ?? "",
  smtpPort: settings.smtpPort,
  smtpUsername: settings.smtpUsername ?? "",
  smtpPassword: "",
  smtpAllowInsecure: settings.smtpAllowInsecure,
  smtpFromAddress: settings.smtpFromAddress ?? "",
  smtpFromName: settings.smtpFromName ?? "",
  smtpReplyTo: settings.smtpReplyTo ?? "",
})

/** The SMTP form with its save and test actions; `form` is null until the saved settings are loaded. */
export function useEmailSettings() {
  const queryClient = useQueryClient()
  const settings = useQuery({ queryKey: ["email-settings"], queryFn: () => api<EmailSettings>("/api/email-settings") })
  const [form, setForm] = useState<EmailForm | null>(null)
  const [loaded, setLoaded] = useState<EmailSettings | undefined>(undefined)
  const [testEmail, setTestEmail] = useState("")
  const [error, setError] = useState<string | null>(null)
  // Loaded or saved settings replace the form (adjusting state while rendering, as React recommends).
  if (settings.data && settings.data !== loaded) {
    setLoaded(settings.data)
    setForm(toForm(settings.data))
  }

  const onError = (e: unknown) => setError(e instanceof Error ? e.message : String(e))
  const save = useMutation({
    mutationFn: (value: EmailForm) => api("/api/email-settings", { method: "PUT", json: { ...value, smtpPort: value.smtpPort ?? 0 } }),
    meta: { silent: true },
    onSuccess: () => {
      setError(null)
      toast.success(t("Email settings saved"))
      return queryClient.invalidateQueries({ queryKey: ["email-settings"] })
    },
    onError,
  })
  const test = useMutation({
    mutationFn: (email: string) => api("/api/email-settings/test", { method: "POST", json: { email } }),
    meta: { silent: true },
    onSuccess: () => {
      setError(null)
      toast.success(t("Test email sent"))
    },
    onError,
  })

  const set = <K extends keyof EmailForm>(key: K, value: EmailForm[K]) => setForm((current) => (current ? { ...current, [key]: value } : current))
  const dirty = !!form && !!settings.data && JSON.stringify(form) !== JSON.stringify(toForm(settings.data))

  return { form, set, dirty, save, test, testEmail, setTestEmail, error, loadError: settings.error, hasPassword: settings.data?.hasPassword ?? false, isComplete: settings.data?.isComplete ?? false }
}

/** Fields and test box of the SMTP form, inside the caller's <form>. */
export function EmailSettingsFields({ email }: { email: ReturnType<typeof useEmailSettings> }) {
  const { form, set, dirty, test, testEmail, setTestEmail, error, hasPassword, isComplete } = email
  if (!form) return null
  return (
    <>
      {error ? (
        <Alert variant="destructive" className="mb-4">
          <AlertTriangleIcon />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <Section title={t("SMTP server")}>
        <Field label={t("Server address")} htmlFor="smtp-server">
          <Input id="smtp-server" value={form.smtpServer} onChange={(e) => set("smtpServer", e.target.value)} placeholder="smtp.gmail.com" />
        </Field>
        <Field label={t("Port")} htmlFor="smtp-port" hint={t("Usually 587 (STARTTLS) or 465 (TLS).")}>
          <NumberInput id="smtp-port" decimals={0} grouping={false} value={form.smtpPort} onValueChange={(value) => set("smtpPort", value)} />
        </Field>
        <Field label={t("User name")} htmlFor="smtp-username" hint={t("Leave empty if the server asks for no sign-in.")}>
          <Input id="smtp-username" autoComplete="off" value={form.smtpUsername} onChange={(e) => set("smtpUsername", e.target.value)} />
        </Field>
        <Field
          label={t("Password")}
          htmlFor="smtp-password"
          hint={
            hasPassword
              ? t("Leave empty to keep the saved password. Changing the server or user name needs it again.")
              : t("Gmail needs an app password, not the normal sign-in password.")
          }
        >
          <Input id="smtp-password" type="password" autoComplete="new-password" value={form.smtpPassword} onChange={(e) => set("smtpPassword", e.target.value)} />
        </Field>
        <SwitchField
          id="smtp-insecure"
          label={t("Allow an insecure connection")}
          description={t("Only for a mail server of your own without TLS or with a self-signed certificate: others could read the password on the way.")}
          checked={form.smtpAllowInsecure}
          onCheckedChange={(checked) => set("smtpAllowInsecure", checked)}
        />
      </Section>
      <Section title={t("Sender")} className="mt-4">
        <Field label={t("Sender address")} htmlFor="smtp-from" hint={t("Leave empty to use the user name. Needed when the user name is not an email address.")}>
          <Input id="smtp-from" type="email" value={form.smtpFromAddress} placeholder={form.smtpUsername} onChange={(e) => set("smtpFromAddress", e.target.value)} />
        </Field>
        <Field label={t("Sender name")} htmlFor="smtp-from-name" hint={t("What recipients see, usually the name of the store.")}>
          <Input id="smtp-from-name" value={form.smtpFromName} onChange={(e) => set("smtpFromName", e.target.value)} />
        </Field>
        <Field label={t("Replies go to")} htmlFor="smtp-reply-to" hint={t("Leave empty to get them at the sender address.")}>
          <Input id="smtp-reply-to" type="email" value={form.smtpReplyTo} onChange={(e) => set("smtpReplyTo", e.target.value)} />
        </Field>
      </Section>
      <Section title={t("Send a test")} description={t("Uses the saved settings.")} className="mt-4">
        <Field label={t("Send to")} htmlFor="smtp-test">
          <div className="flex gap-2">
            <Input
              id="smtp-test"
              type="email"
              value={testEmail}
              onChange={(e) => setTestEmail(e.target.value)}
              onKeyDown={(e) => {
                // Enter would submit (save) the form around it.
                if (e.key === "Enter") e.preventDefault()
              }}
            />
            <Button type="button" variant="outline" disabled={!testEmail.trim() || dirty || !isComplete || test.isPending} onClick={() => test.mutate(testEmail)}>
              {test.isPending ? t("Sending…") : t("Send a test")}
            </Button>
          </div>
        </Field>
      </Section>
    </>
  )
}

type EmailSending = { workerEnabled: boolean; maxPerMinute: number | null; enabledTypes: string[]; queuedTypes: string[]; optionalTypes: string[]; movableTypes: string[] }

const HINT: Record<string, string> = {
  ORDER_PLACED: t("With the products, the address and the total, right after the order is placed."),
  PAYMENT_SUCCEEDED: t("When an online payment or a transfer arrives."),
  ORDER_CANCELED: t("Also when an unpaid order is canceled automatically."),
  SHIPMENT_DISPATCHED: t("With the tracking link, once the parcel was picked up."),
  REFUND_SUCCEEDED: t("With the amount, once the refund went through."),
}

/** What the store sends and how (api/email-settings/sending). */
function useEmailSending() {
  const queryClient = useQueryClient()
  const saved = useQuery({ queryKey: ["email-sending"], queryFn: () => api<EmailSending>("/api/email-settings/sending") })
  const [draft, setDraft] = useState<EmailSending | null>(null)
  const form = draft ?? saved.data ?? null
  const save = useMutation({
    mutationFn: (value: EmailSending) => api("/api/email-settings/sending", { method: "PUT", json: { ...value, maxPerMinute: value.maxPerMinute ?? 0 } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["email-sending"] })
      setDraft(null)
      toast.success(t("Email settings saved"))
    },
  })
  return { form, set: (change: Partial<EmailSending>) => form && setDraft({ ...form, ...change }), dirty: !!draft && JSON.stringify(draft) !== JSON.stringify(saved.data), save, loadError: saved.error }
}

const toggled = (list: string[], item: string, on: boolean) => (on ? [...list, item] : list.filter((x) => x !== item))

function EmailSendingFields({ form, set }: { form: EmailSending; set: (change: Partial<EmailSending>) => void }) {
  return (
    <>
      <Section title={t("Emails to customers")}>
        {form.optionalTypes.map((type) => (
          <SwitchField
            key={type}
            id={`email-${type}`}
            label={emailType(type)}
            description={HINT[type]}
            checked={form.enabledTypes.includes(type)}
            onCheckedChange={(on) => set({ enabledTypes: form.optionalTypes.filter((x) => toggled(form.enabledTypes, type, on).includes(x)) })}
          />
        ))}
      </Section>
      <Section
        title={t("Sending queue")}
        description={t("The back office sends the emails of the queue one after the other and tries again when the mail server is down.")}
        className="mt-4"
      >
        <SwitchField
          id="email-worker"
          label={t("Send emails")}
          description={t("Turn off to stop at once: emails are kept and go out when it is on again. Password resets wait too.")}
          checked={form.workerEnabled}
          onCheckedChange={(workerEnabled) => set({ workerEnabled })}
        />
        <Field label={t("Emails per minute")} htmlFor="email-per-minute" hint={t("The limit of your mail service. A fifth is kept for password resets and invitations.")}>
          <NumberInput id="email-per-minute" decimals={0} min={1} value={form.maxPerMinute} onValueChange={(maxPerMinute) => set({ maxPerMinute })} />
        </Field>
        <Field label={t("Sent through the queue")} hint={t("The others are still sent directly, at the moment they are written. Move them one by one and watch the email log.")}>
          <div className="grid gap-2">
            {form.movableTypes.map((type) => (
              <CheckboxField
                key={type}
                label={emailType(type)}
                checked={form.queuedTypes.includes(type)}
                onCheckedChange={(on) => set({ queuedTypes: form.movableTypes.filter((x) => toggled(form.queuedTypes, type, on).includes(x)) })}
              />
            ))}
          </div>
        </Field>
      </Section>
    </>
  )
}

/** "System > Outgoing email": the SMTP server, and what goes through it (api/email-settings). */
export function EmailSettingsPage() {
  const email = useEmailSettings()
  const sending = useEmailSending()
  const { form, save } = email
  const loadError = email.loadError ?? sending.loadError
  const saving = save.isPending || sending.save.isPending
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        // Two records: only what changed is saved.
        if (email.dirty && form) save.mutate(form)
        if (sending.dirty && sending.form) sending.save.mutate(sending.form)
      }}
    >
      <PageHeader
        title={t("Outgoing email")}
        description={t("The mailbox that sends every email of the store: orders, password resets, staff invitations.")}
        actions={
          <>
            <Can permission="mail.view">
              <Button type="button" variant="outline" render={<Link to="/email-jobs" />}>
                <MailsIcon />
                {t("Email log")}
              </Button>
            </Can>
            <Button type="submit" disabled={saving || (!email.dirty && !sending.dirty)}>
              {saving ? t("Saving…") : t("Save settings")}
            </Button>
          </>
        }
      />
      {loadError ? (
        <ErrorState error={loadError} />
      ) : !form || !sending.form ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <div className="grid items-start gap-6 xl:grid-cols-2">
          <div className="min-w-0">
            <EmailSettingsFields email={email} />
          </div>
          <div className="min-w-0">
            <EmailSendingFields form={sending.form} set={sending.set} />
          </div>
        </div>
      )}
    </form>
  )
}
