import { useMutation } from "@tanstack/react-query"
import { AlertTriangleIcon, CircleCheckIcon } from "lucide-react"
import { useState, type FormEvent } from "react"
import { Link, useSearchParams } from "react-router"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { AuthShell, AuthTitle } from "@/components/auth-shell"
import { useAntiforgery } from "@/lib/auth"
import { api, ApiError } from "@/lib/api"
import { t } from "@/lib/i18n"
import { staffPasswordProblem } from "@/lib/password"

/** Sets a password from an emailed link: a reset, or the invitation of a new staff member (`?invite=1`). */
export default function ResetPasswordPage() {
  const [params] = useSearchParams()
  const email = params.get("email") ?? ""
  const code = params.get("code") ?? ""
  const invite = params.get("invite") === "1"
  const xsrf = useAntiforgery()
  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({})

  const reset = useMutation({
    mutationFn: () => api("/api/account/reset-password", { method: "POST", json: { email, code, password }, on401: "throw" }),
    meta: { silent: true },
  })

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const next = { password: staffPasswordProblem(password), confirm: password !== confirm ? t("The passwords do not match.") : undefined }
    setErrors(next)
    if (!next.password && !next.confirm) reset.mutate()
  }

  const title = invite ? t("Set password") : t("Reset password")

  if (!email || !code) {
    return (
      <AuthShell>
        <FieldGroup>
          <AuthTitle id="reset-title" title={title} />
          <Alert variant="destructive">
            <AlertTriangleIcon />
            <AlertDescription>{t("The link is incomplete. Open the link from the email again or request a new one.")}</AlertDescription>
          </Alert>
          <FieldDescription className="text-center">
            <Link to="/forgot-password">{t("Request a new link")}</Link>
          </FieldDescription>
        </FieldGroup>
      </AuthShell>
    )
  }

  return (
    <AuthShell>
      {reset.isSuccess ? (
        <FieldGroup>
          <AuthTitle id="reset-title" title={title} />
          <Alert>
            <CircleCheckIcon />
            <AlertTitle>{t("Password saved")}</AlertTitle>
            <AlertDescription>{t("You can now sign in with your new password.")}</AlertDescription>
          </Alert>
          <Button render={<Link to="/login" />}>{t("Sign in")}</Button>
        </FieldGroup>
      ) : (
        <form noValidate onSubmit={submit} aria-labelledby="reset-title">
          <FieldGroup>
            <AuthTitle
              id="reset-title"
              title={title}
              description={invite ? t("Welcome! Set a password for {0} to get started.", [email]) : t("Enter a new password for {0}.", [email])}
            />

            {reset.error ? (
              <Alert variant="destructive">
                <AlertTriangleIcon />
                <AlertDescription>{reset.error instanceof ApiError ? reset.error.message : t("Could not save the password. Try again later.")}</AlertDescription>
              </Alert>
            ) : null}

            <Field data-invalid={!!errors.password || undefined}>
              <FieldLabel htmlFor="password">{t("New password")}</FieldLabel>
              <Input id="password" type="password" autoComplete="new-password" autoFocus value={password} aria-invalid={!!errors.password} onChange={(e) => setPassword(e.target.value)} />
              <FieldDescription>{t("At least 8 characters, with letters and digits.")}</FieldDescription>
              {errors.password ? <FieldError>{errors.password}</FieldError> : null}
            </Field>

            <Field data-invalid={!!errors.confirm || undefined}>
              <FieldLabel htmlFor="confirm">{t("Repeat password")}</FieldLabel>
              <Input id="confirm" type="password" autoComplete="new-password" value={confirm} aria-invalid={!!errors.confirm} onChange={(e) => setConfirm(e.target.value)} />
              {errors.confirm ? <FieldError>{errors.confirm}</FieldError> : null}
            </Field>

            <Field>
              <Button type="submit" disabled={reset.isPending || xsrf.isPending}>
                {reset.isPending ? t("Saving…") : t("Save password")}
              </Button>
            </Field>

            <FieldDescription className="text-center">
              <Link to="/login">{t("Back to sign-in")}</Link>
            </FieldDescription>
          </FieldGroup>
        </form>
      )}
    </AuthShell>
  )
}
