"use client";

import { Globe } from "lucide-react";
import { localePath } from "@/lib/locale";
import { useI18n } from "./i18n-provider";
import { currentPath } from "./link";

/** Opens the same page in another language (its own address). */
export function LanguageSwitcher({ languages, current }: { languages: { id: string; name: string; prefix: string }[]; current: string }) {
  const { t, prefix } = useI18n();

  return (
    <label className="relative hidden items-center sm:flex">
      <span className="sr-only">{t("Language")}</span>
      <Globe className="pointer-events-none absolute left-3 size-4 text-muted" />
      <select
        value={current}
        onChange={(e) => {
          const language = languages.find((l) => l.id === e.target.value);
          if (language) window.location.assign(localePath(language.prefix, currentPath(prefix)) + window.location.search);
        }}
        className="cursor-pointer appearance-none rounded-full bg-transparent py-2 pl-9 pr-3 text-sm font-medium hover:bg-stone-100 focus:outline-none"
      >
        {languages.map((l) => (
          <option key={l.id} value={l.id}>
            {l.name}
          </option>
        ))}
      </select>
    </label>
  );
}
