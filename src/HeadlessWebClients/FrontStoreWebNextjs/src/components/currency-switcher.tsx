"use client";

import { useTransition } from "react";
import { setCurrency } from "@/app/actions/account";
import { useT } from "./i18n-provider";

/** The currency prices are shown in; orders are charged in the store's. */
export function CurrencySwitcher({ codes, current }: { codes: string[]; current: string }) {
  const t = useT();
  const [pending, start] = useTransition();

  return (
    <label className="relative hidden items-center sm:flex">
      <span className="sr-only">{t("Tiền tệ")}</span>
      <select
        value={current}
        disabled={pending}
        onChange={(e) => start(() => setCurrency(e.target.value))}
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
