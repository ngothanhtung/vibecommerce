import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { AlertTriangleIcon, CopyIcon, DownloadIcon, KeyRoundIcon, ShieldAlertIcon, ShieldCheckIcon } from "lucide-react"
import { useState, type FormEvent } from "react"
import { useSearchParams } from "react-router"
import { toast } from "sonner"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { ErrorState, Field, PageHeader, Section } from "@/components/common"
import { FlagDot } from "@/components/status"
import { api, ApiError } from "@/lib/api"
import { dialogBody, dialogHeaderBar } from "@/lib/dialog"
import { formatDateTime } from "@/lib/format"
import { t } from "@/lib/i18n"
import { staffPasswordProblem } from "@/lib/password"
import { sessionQueryKey } from "@/lib/session"

/* The signed-in staff member's own security: password and two-step sign-in (api/account/...). */

type SecurityState = { email: string; twoFactorEnabled: boolean; recoveryCodesLeft: number; twoFactorRequired: boolean; lastSignedInOn: string | null }
type Setup = { sharedKey: string; authenticatorUri: string; qrCode: string }

const message = (error: unknown) => (error instanceof ApiError || error instanceof Error ? error.message : String(error))

export default function AccountSecurityPage() {
  const [params] = useSearchParams()
  const queryClient = useQueryClient()
  const state = useQuery({ queryKey: ["account-security"], queryFn: () => api<SecurityState>("/api/account/security") })
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null)

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["account-security"] })
    queryClient.invalidateQueries({ queryKey: sessionQueryKey })
  }

  if (state.error) return <ErrorState error={state.error} />
  const s = state.data
  const mustEnable = (params.get("required") === "1" || s?.twoFactorRequired) && s && !s.twoFactorEnabled

  return (
    <>
      <PageHeader title={t("Account security")} description={s ? t("Account {0}", [s.email]) : undefined} />
      {mustEnable ? (
        <Alert variant="destructive" className="mb-6">
          <ShieldAlertIcon />
          <AlertTitle>{t("Two-step sign-in required")}</AlertTitle>
          <AlertDescription>{t("The store requires every staff member to use two-step sign-in. Turn it on below to keep using the back office.")}</AlertDescription>
        </Alert>
      ) : null}
      <div className="grid max-w-3xl gap-6">
        <TwoFactorSection state={s} onChanged={refresh} onRecoveryCodes={setRecoveryCodes} />
        <ChangePasswordSection />
        {s?.lastSignedInOn ? <p className="text-sm text-muted-foreground">{t("Last sign-in: {0}", [formatDateTime(s.lastSignedInOn)])}</p> : null}
      </div>
      <RecoveryCodesDialog codes={recoveryCodes} onClose={() => setRecoveryCodes(null)} />
    </>
  )
}

function TwoFactorSection({ state, onChanged, onRecoveryCodes }: { state?: SecurityState; onChanged: () => void; onRecoveryCodes: (codes: string[]) => void }) {
  const [setup, setSetup] = useState<Setup | null>(null)
  const [code, setCode] = useState("")
  const [prompt, setPrompt] = useState<"disable" | "codes" | null>(null)

  const start = useMutation({
    mutationFn: () => api<Setup>("/api/account/two-factor/setup", { method: "POST" }),
    onSuccess: setSetup,
    onError: (e) => toast.error(message(e)),
  })

  const enable = useMutation({
    mutationFn: () => api<{ recoveryCodes: string[] }>("/api/account/two-factor/enable", { method: "POST", json: { code } }),
    meta: { silent: true },
    onSuccess: (answer) => {
      setSetup(null)
      setCode("")
      onRecoveryCodes(answer.recoveryCodes)
      toast.success(t("Two-step sign-in is on"))
      onChanged()
    },
  })

  const disable = useMutation({
    mutationFn: (password: string) => api("/api/account/two-factor/disable", { method: "POST", json: { password } }),
    meta: { silent: true },
    onSuccess: () => {
      setPrompt(null)
      toast.success(t("Two-step sign-in is off"))
      onChanged()
    },
  })

  const renew = useMutation({
    mutationFn: (password: string) => api<{ recoveryCodes: string[] }>("/api/account/two-factor/recovery-codes", { method: "POST", json: { password } }),
    meta: { silent: true },
    onSuccess: (answer) => {
      setPrompt(null)
      onRecoveryCodes(answer.recoveryCodes)
      onChanged()
    },
  })

  return (
    <Section
      title={t("Two-step sign-in")}
      description={t("Besides your password, every sign-in needs a 6-digit code from an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password…).")}
    >
      <Field label={t("Status")}>
        <div className="flex min-h-8 items-center">
          {state ? <FlagDot on={state.twoFactorEnabled} onLabel={t("Enabled")} offLabel={t("Not enabled")} /> : null}
        </div>
      </Field>

      {state?.twoFactorEnabled ? (
        <>
          <Field label={t("Recovery codes left")}>
            <div className="flex min-h-8 items-center gap-2 tabular-nums">
              {state.recoveryCodesLeft}
              {state.recoveryCodesLeft <= 3 ? <span className="text-sm text-destructive">{t("Running low, create new codes.")}</span> : null}
            </div>
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setPrompt("codes")}>
              <KeyRoundIcon aria-hidden /> {t("New recovery codes")}
            </Button>
            {state.twoFactorRequired ? null : (
              <Button variant="outline" onClick={() => setPrompt("disable")}>
                {t("Turn off two-step sign-in")}
              </Button>
            )}
          </div>
        </>
      ) : setup ? (
        <form
          className="grid gap-4"
          noValidate
          onSubmit={(event: FormEvent) => {
            event.preventDefault()
            if (code.trim()) enable.mutate()
          }}
        >
          <ol className="grid list-decimal gap-4 pl-5 text-sm">
            <li>
              <p>{t("Open the authenticator app on your phone and scan this QR code:")}</p>
              <img src={setup.qrCode} alt={t("Two-step sign-in QR code")} className="mt-2 size-48 rounded-md border bg-white p-2" />
              <p className="mt-2 text-muted-foreground">
                {t("Can't scan it? Enter this key in the app:")} <code className="font-mono text-foreground">{setup.sharedKey}</code>
              </p>
            </li>
            <li>
              <p>{t("Enter the 6-digit code the app shows:")}</p>
            </li>
          </ol>
          {enable.error ? (
            <Alert variant="destructive">
              <AlertTriangleIcon />
              <AlertDescription>{message(enable.error)}</AlertDescription>
            </Alert>
          ) : null}
          <Field label={t("Authentication code")} htmlFor="totp">
            <Input id="totp" inputMode="numeric" autoComplete="one-time-code" maxLength={7} placeholder="123456" value={code} onChange={(e) => setCode(e.target.value)} />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" disabled={enable.isPending || !code.trim()}>
              {enable.isPending ? t("Checking…") : t("Turn on two-step sign-in")}
            </Button>
            <Button type="button" variant="outline" onClick={() => setSetup(null)}>
              {t("Cancel")}
            </Button>
          </div>
        </form>
      ) : (
        <div>
          <Button onClick={() => start.mutate()} disabled={start.isPending}>
            <ShieldCheckIcon aria-hidden /> {t("Set up two-step sign-in")}
          </Button>
        </div>
      )}

      <PasswordPrompt
        open={prompt !== null}
        title={prompt === "disable" ? t("Turn off two-step sign-in?") : t("Create new recovery codes?")}
        description={prompt === "disable" ? t("Signing in will only need your password. Enter your password to confirm.") : t("Your old recovery codes will stop working. Enter your password to confirm.")}
        confirmLabel={prompt === "disable" ? t("Turn off two-step sign-in") : t("Create new codes")}
        pending={disable.isPending || renew.isPending}
        error={prompt === "disable" ? disable.error : renew.error}
        onConfirm={(password) => (prompt === "disable" ? disable.mutate(password) : renew.mutate(password))}
        onClose={() => {
          setPrompt(null)
          disable.reset()
          renew.reset()
        }}
      />
    </Section>
  )
}

/** Also a step of the setup wizard, which moves on with `onChanged`. */
export function ChangePasswordSection({ onChanged }: { onChanged?: () => void }) {
  const [current, setCurrent] = useState("")
  const [next, setNext] = useState("")
  const [confirm, setConfirm] = useState("")
  const [errors, setErrors] = useState<{ next?: string; confirm?: string; current?: string }>({})

  const change = useMutation({
    mutationFn: () => api("/api/account/password", { method: "POST", json: { currentPassword: current, newPassword: next } }),
    meta: { silent: true },
    onSuccess: () => {
      toast.success(t("Password changed. Your other sessions will be signed out."))
      setCurrent("")
      setNext("")
      setConfirm("")
      onChanged?.()
    },
  })

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const found = {
      current: current ? undefined : t("Enter your current password."),
      next: staffPasswordProblem(next),
      confirm: next !== confirm ? t("The passwords do not match.") : undefined,
    }
    setErrors(found)
    if (!found.current && !found.next && !found.confirm) change.mutate()
  }

  return (
    <form onSubmit={submit} noValidate>
      <Section title={t("Change password")} description={t("Changing your password signs out your other sessions.")}>
        {change.error ? (
          <Alert variant="destructive">
            <AlertTriangleIcon />
            <AlertDescription>{message(change.error)}</AlertDescription>
          </Alert>
        ) : null}
        <Field label={t("Current password")} htmlFor="currentPassword" error={errors.current}>
          <Input id="currentPassword" type="password" autoComplete="current-password" value={current} aria-invalid={!!errors.current} onChange={(e) => setCurrent(e.target.value)} />
        </Field>
        <Field label={t("New password")} htmlFor="newPassword" error={errors.next} hint={t("At least 8 characters, with letters and digits.")}>
          <Input id="newPassword" type="password" autoComplete="new-password" value={next} aria-invalid={!!errors.next} onChange={(e) => setNext(e.target.value)} />
        </Field>
        <Field label={t("Repeat new password")} htmlFor="confirmPassword" error={errors.confirm}>
          <Input id="confirmPassword" type="password" autoComplete="new-password" value={confirm} aria-invalid={!!errors.confirm} onChange={(e) => setConfirm(e.target.value)} />
        </Field>
        <div>
          <Button type="submit" disabled={change.isPending}>
            {change.isPending ? t("Saving…") : t("Change password")}
          </Button>
        </div>
      </Section>
    </form>
  )
}

function PasswordPrompt({
  open,
  title,
  description,
  confirmLabel,
  pending,
  error,
  onConfirm,
  onClose,
}: {
  open: boolean
  title: string
  description: string
  confirmLabel: string
  pending: boolean
  error: unknown
  onConfirm: (password: string) => void
  onClose: () => void
}) {
  const [password, setPassword] = useState("")
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setPassword("")
          onClose()
        }
      }}
    >
      <DialogContent className="sm:max-w-md">
        <form
          className="contents"
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            if (password) onConfirm(password)
          }}
        >
          <DialogHeader className={dialogHeaderBar}>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          <div className={dialogBody}>
            {error ? (
              <Alert variant="destructive" className="mb-4">
                <AlertTriangleIcon />
                <AlertDescription>{message(error)}</AlertDescription>
              </Alert>
            ) : null}
            <Input type="password" autoComplete="current-password" autoFocus aria-label={t("Password")} value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t("Cancel")}
            </Button>
            <Button type="submit" disabled={pending || !password}>
              {confirmLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Shows new recovery codes once (copy / download); they are never shown again. */
function RecoveryCodesDialog({ codes, onClose }: { codes: string[] | null; onClose: () => void }) {
  const text = codes?.join("\n") ?? ""
  return (
    <Dialog open={!!codes} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader className={dialogHeaderBar}>
          <DialogTitle>{t("Recovery code")}</DialogTitle>
          <DialogDescription>{t("Keep these codes somewhere safe. Each one signs you in once if you lose your phone. They will not be shown again.")}</DialogDescription>
        </DialogHeader>
        <div className={dialogBody}>
          <ul className="grid grid-cols-2 gap-2 rounded-md border bg-muted/40 p-4 font-mono text-sm">
            {codes?.map((c) => <li key={c}>{c}</li>)}
          </ul>
        </div>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => navigator.clipboard.writeText(text).then(() => toast.success(t("Recovery codes copied")))}
          >
            <CopyIcon aria-hidden /> {t("Copy")}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              const url = URL.createObjectURL(new Blob([text + "\n"], { type: "text/plain" }))
              const a = document.createElement("a")
              a.href = url
              a.download = "vibecommerce-recovery-codes.txt"
              a.click()
              setTimeout(() => URL.revokeObjectURL(url), 1000)
            }}
          >
            <DownloadIcon aria-hidden /> {t("Download")}
          </Button>
          <Button type="button" onClick={onClose}>
            {t("I saved them")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
