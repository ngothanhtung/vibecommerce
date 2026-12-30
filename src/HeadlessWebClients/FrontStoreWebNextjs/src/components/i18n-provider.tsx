"use client";

import { createContext, useContext, useMemo } from "react";
import { translator, type Lang, type Translate } from "@/lib/i18n";

/** `prefix`: language prefix of the address, "" or "/en"; links use components/link.tsx, which adds it. */
type I18n = { t: Translate; lang: Lang; culture: string; prefix: string; timeZone: string };

const I18nContext = createContext<I18n | null>(null);

export function I18nProvider({ lang, culture, prefix, timeZone, children }: Omit<I18n, "t"> & { children: React.ReactNode }) {
  const value = useMemo(() => ({ t: translator(lang), lang, culture, prefix, timeZone }), [lang, culture, prefix, timeZone]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n must be used inside <I18nProvider>.");
  return value;
}

export function useT() {
  return useI18n().t;
}
