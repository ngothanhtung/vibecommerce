import type { LayoutData } from "#shared/types/pages";
import type { PageLocale } from "#shared/utils/i18n";

/** Prints structured data for search engines (utils/structured-data.ts); null = nothing to say. */
export function useStructuredData(build: (page: { layout: LayoutData; locale: PageLocale }) => object | null) {
  const layout = useLayoutData();
  const locale = useLocale();
  useHead({
    script: () => {
      const data = layout.value.site.url ? build({ layout: layout.value, locale: locale.value }) : null;
      // "<" is escaped so no text of the store can close the script element.
      return data ? [{ type: "application/ld+json", innerHTML: JSON.stringify({ "@context": "https://schema.org", ...data }).replaceAll("<", "\\u003c") }] : [];
    },
  });
}
