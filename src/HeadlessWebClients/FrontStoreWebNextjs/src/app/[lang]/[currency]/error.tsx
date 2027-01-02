"use client";

import { useT } from "@/components/i18n-provider";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useT();
  return (
    <div className="container-page flex max-w-xl flex-col items-center py-24 text-center">
      <h1 className="text-3xl font-semibold">{t("Something went wrong")}</h1>
      <p className="mt-3 text-muted">{t("Could not reach the store server. Please try again.")}</p>
      <button type="button" className="btn-primary mt-8" onClick={reset}>
        {t("Try again")}
      </button>
    </div>
  );
}
