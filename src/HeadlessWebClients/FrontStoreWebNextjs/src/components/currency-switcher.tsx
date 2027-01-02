"use client";

import { COOKIE, PREFERENCE_MAX_AGE } from "@/lib/session-cookies";
import { useT } from "./i18n-provider";

/** Each currency has its own static pages: the proxy picks them by this cookie, so the page is loaded again. */
function pick(code: string) {
  const secure = window.location.protocol === "https:" ? "; secure" : "";
  document.cookie = `${COOKIE.currency}=${encodeURIComponent(code)}; path=/; max-age=${PREFERENCE_MAX_AGE}; samesite=lax${secure}`;
  window.location.reload();
}

/** The currency prices are shown in; orders are charged in the store's. */
export function CurrencySwitcher({ codes, current }: { codes: string[]; current: string }) {
  const t = useT();

  return (
    <label className="relative hidden items-center sm:flex">
      <span className="sr-only">{t("Currency")}</span>
      <select
        value={current}
        onChange={(e) => pick(e.target.value)}
        className="cursor-pointer appearance-none rounded-full bg-transparent px-3 py-2 text-sm font-medium hover:bg-stone-100 focus:outline-none"
      >
        {codes.map((code) => (
          <option key={code} value={code}>
            {code}
          </option>
        ))}
      </select>
    </label>
  );
}
