import vi from "~/locales/vi";
import { langOf, translator, type Lang, type PageLocale } from "#shared/utils/i18n";

const translators = { en: translator(null), vi: translator(vi) };

export const useLocale = () =>
  useState<PageLocale>("locale", () => {
    const locale = useRequestEvent()?.context.vibe?.locale;
    // Only the error page of a store that cannot be reached has none.
    return locale ?? { culture: "en-US", prefix: "", currency: { culture: "en-US", code: "USD", decimals: 2, rate: 1, roundTo: 0, symbol: null, isStore: true } };
  });

/** Language of the page: it does not change without loading the page again. */
export function useI18n() {
  const locale = useLocale().value;
  const lang: Lang = langOf(locale.culture);
  return { ...locale, lang, t: translators[lang], number: (value: number) => value.toLocaleString(locale.culture) };
}
