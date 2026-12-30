import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { AlertTriangleIcon } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { api } from "@/lib/api"
import { t } from "@/lib/i18n"
import { Field, Section } from "@/components/common"
import { DialogForm, DialogLoading } from "@/components/form-dialog"
import { NumberInput } from "@/components/number-input"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

type EmailSettings = { smtpServer: string | null; smtpPort: number; smtpUsername: string | null; hasPassword: boolean }

type EmailForm = { smtpServer: string; smtpPort: number | null; smtpUsername: string; smtpPassword: string }

const toForm = (settings: EmailSettings): EmailForm => ({
  smtpServer: settings.smtpServer ?? "",
  smtpPort: settings.smtpPort,
  smtpUsername: settings.smtpUsername ?? "",
  smtpPassword: "",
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
      toast.success(t("Đã lưu cấu hình email"))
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
      toast.success(t("Đã gửi email thử"))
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
      <Section title={t("Máy chủ SMTP")}>
        <Field label={t("Địa chỉ máy chủ")} htmlFor="smtp-server">
          <Input id="smtp-server" value={form.smtpServer} onChange={(e) => set("smtpServer", e.target.value)} placeholder="smtp.gmail.com" />
        </Field>
        <Field label={t("Cổng")} htmlFor="smtp-port" hint={t("Thường là 587 (STARTTLS) hoặc 465 (TLS).")}>
          <NumberInput id="smtp-port" decimals={0} grouping={false} value={form.smtpPort} onValueChange={(value) => set("smtpPort", value)} />
        </Field>
        <Field label={t("Tên đăng nhập")} htmlFor="smtp-username" hint={t("Một địa chỉ email, cũng là địa chỉ người gửi.")}>
          <Input id="smtp-username" type="email" autoComplete="off" value={form.smtpUsername} onChange={(e) => set("smtpUsername", e.target.value)} />
        </Field>
        <Field
          label={t("Mật khẩu")}
          htmlFor="smtp-password"
          hint={
            hasPassword
              ? t("Để trống để giữ mật khẩu đã lưu. Đổi máy chủ hoặc tên đăng nhập thì phải nhập lại.")
              : t("Gmail cần mật khẩu ứng dụng, không dùng mật khẩu đăng nhập thường.")
          }
        >
          <Input id="smtp-password" type="password" autoComplete="new-password" value={form.smtpPassword} onChange={(e) => set("smtpPassword", e.target.value)} />
        </Field>
      </Section>
      <Section title={t("Gửi thử")} description={t("Dùng cấu hình đã lưu.")} className="mt-4">
        <Field label={t("Gửi tới")} htmlFor="smtp-test">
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
              {test.isPending ? t("Đang gửi…") : t("Gửi thử")}
            </Button>
          </div>
        </Field>
      </Section>
    </>
  )
}

/** "Hệ thống > Cài đặt > Email gửi đi": the SMTP server of every email the store sends (api/email-settings). */
export function EmailSettingsPage() {
  const email = useEmailSettings()
  const { form, save } = email
  if (!form) return <DialogLoading title={t("Email gửi đi")} error={email.loadError} />
  return (
    <DialogForm
      title={t("Email gửi đi")}
      description={t("Hộp thư dùng để gửi mọi email của cửa hàng: đơn hàng, đặt lại mật khẩu, lời mời nhân sự.")}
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
