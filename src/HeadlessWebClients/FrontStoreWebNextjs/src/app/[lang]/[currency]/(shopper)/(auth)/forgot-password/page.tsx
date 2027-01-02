"use client";

import { useState, useTransition } from "react";
import { forgotPassword } from "@/app/actions/auth";
import { SubmitButton, TextField, formValues } from "@/components/form-bits";
import { useT } from "@/components/i18n-provider";
import Link from "@/components/link";

export default function ForgotPasswordPage() {
  const t = useT();
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <>
      <h1 className="text-3xl font-semibold">{t("Forgot password")}</h1>
      {sent ? (
        <p className="alert-success mt-8">{t("If this email has an account, we have sent password reset instructions. Please check your inbox.")}</p>
      ) : (
        <form
          className="mt-8 space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            const { email } = formValues(e.currentTarget);
            start(async () => {
              const result = await forgotPassword(email);
              if (result.ok) setSent(true);
              else setError(result.error);
            });
          }}
        >
          <p className="text-sm text-muted">{t("Enter your email and we will send you a link to reset your password.")}</p>
          {error && <p className="alert-error">{error}</p>}
          <TextField label={t("Email")} name="email" type="email" required autoComplete="email" />
          <SubmitButton pending={pending} className="w-full">
            {t("Send link")}
          </SubmitButton>
        </form>
      )}
      <p className="mt-8 text-center text-sm">
        <Link href="/login" className="text-brand hover:underline">
          {t("Back to sign in")}
        </Link>
      </p>
    </>
  );
}
