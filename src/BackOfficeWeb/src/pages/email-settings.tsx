import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { AlertTriangleIcon } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { api } from "@/lib/api"
import { t } from "@/lib/i18n"
import { Field, Section, SwitchField } from "@/components/common"
import { DialogForm, DialogLoading } from "@/components/form-dialog"
import { NumberInput } from "@/components/number-input"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

type EmailSettings = { smtpServer: string | null; smtpPort: number; smtpUsername: string | null; hasPassword: boolean; smtpAllowInsecure: boolean }

type EmailForm = { smtpServer: string; smtpPort: number | null; smtpUsername: string; smtpPassword: string; smtpAllowInsecure: boolean }

const toForm = (settings: EmailSettings): EmailForm => ({
  smtpServer: settings.smtpServer ?? "",
  smtpPort: settings.smtpPort,
  smtpUsername: settings.smtpUsername ?? "",
  smtpPassword: "",
  smtpAllowInsecure: settings.smtpAllowInsecure,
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
      // Stays open: the next step is sending a test email.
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

  return { form, set, dirty, save, test, testEmail, setTestEmail, error, loadError: settings.error, hasPassword: settings.data?.hasPassword ?? false }
}

/** Fields and test box of the SMTP form, inside the caller's <form>. */
export function EmailSettingsFields({ email }: { email: ReturnType<typeof useEmailSettings> }) {
  const { form, set, dirty, test, testEmail, setTestEmail, error, hasPassword } = email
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
        <Field label={t("User name")} htmlFor="smtp-username" hint={t("An email address, also the sender address.")}>
          <Input id="smtp-username" type="email" autoComplete="off" value={form.smtpUsername} onChange={(e) => set("smtpUsername", e.target.value)} />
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
            <Button type="button" variant="outline" disabled={!testEmail.trim() || dirty || !hasPassword || test.isPending} onClick={() => test.mutate(testEmail)}>
              {test.isPending ? t("Sending…") : t("Send a test")}
            </Button>
          </div>
        </Field>
      </Section>
    </>
  )
}

/** "System > Settings > Outgoing email": the SMTP server of every email the store sends (api/email-settings). */
export function EmailSettingsPage() {
  const email = useEmailSettings()
  const { form, save } = email
  if (!form) return <DialogLoading title={t("Outgoing email")} error={email.loadError} />
  return (
    <DialogForm
      title={t("Outgoing email")}
      description={t("The mailbox that sends every email of the store: orders, password resets, staff invitations.")}
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate(form)
      }}
      submitting={save.isPending}
      submitDisabled={!email.dirty}
    >
      <EmailSettingsFields email={email} />
    </DialogForm>
  )
}
