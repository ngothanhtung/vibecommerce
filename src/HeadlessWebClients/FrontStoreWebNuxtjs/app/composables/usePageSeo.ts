import type { LinkRel } from "~/utils/links";
import { localePath, prefixOf } from "#shared/utils/locale";

type PageSeo = { title?: string; description?: string; image?: string; index?: boolean };

/**
 * Title, description, canonical and hreflang links of a page ("x-default" = the default language). `index: false` for pages
 * of one shopper and search results. Links need the public address of the site (SITE_URL).
 */
export function usePageSeo(page: PageSeo | (() => PageSeo)) {
  const { t, prefix } = useI18n();
  const { site, store } = useLayoutData().value;
  const { path } = useRoute();
  const seo = computed(() => (typeof page === "function" ? page() : page));

  const links = computed<LinkRel[]>(() => {
    if (seo.value.index === false || !site.url) return [];
    const languages = store.cultures.length > 1 ? store.cultures.map((c) => ({ rel: "alternate" as const, hreflang: c.id, href: site.url + localePath(prefixOf(c.id, store), path) })) : [];
    return [
      { rel: "canonical", href: site.url + localePath(prefix, path) },
      ...languages,
      ...(languages.length > 0 ? [{ rel: "alternate" as const, hreflang: "x-default", href: site.url + path }] : []),
    ];
  });

  useHead({ title: () => seo.value.title ?? "", link: links });
  useSeoMeta({
    description: () => seo.value.description || t("Cửa hàng trực tuyến"),
    robots: () => (seo.value.index === false ? "noindex" : undefined),
    ogImage: () => seo.value.image,
  });
}
