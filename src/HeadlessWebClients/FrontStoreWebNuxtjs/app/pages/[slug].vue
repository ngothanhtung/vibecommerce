<script setup lang="ts">
import type { SlugPage } from "#shared/types/pages";
import { htmlToText } from "#shared/utils/format";

/** Products, categories, brands, CMS pages and news all live at "/{slug}" (server/api/slugs). */
const { t } = useI18n();
const { find } = useApi();
const { site } = useLayoutData().value;
const slug = String(useRoute().params.slug);
const { data: page } = await usePageData(`slug:${slug}`, () => find<SlugPage>(`/api/slugs/${encodeURIComponent(slug)}`));

type Meta = { title: string | null; description: string | null } | null;

function seoOf(name: string, meta?: Meta, text?: string | null, image?: string) {
  return {
    title: meta?.title || name,
    description: meta?.description || htmlToText(text).slice(0, 160) || t("{0} tại {1}: xem thông tin và mua sắm trực tuyến.", name, site.name),
    image,
  };
}

function seo(entry: SlugPage) {
  switch (entry.type) {
    case "Product":
      return seoOf(entry.product.name, entry.product.meta, entry.product.shortDescription, entry.product.images[0]?.url);
    case "Category":
      return seoOf(entry.category.name, entry.category.meta, entry.category.description);
    case "Brand":
      return seoOf(entry.brand.name, null, entry.brand.description);
    case "Page":
      return seoOf(entry.page.name, entry.page.meta, entry.page.body);
    case "PageCategory":
      return seoOf(entry.category.name, { title: entry.category.metaTitle, description: entry.category.metaDescription }, entry.category.description);
    case "NewsItem":
      return seoOf(entry.news.name, entry.news.meta, entry.news.shortContent);
    case "NewsCategory":
      return seoOf(entry.name);
  }
}
if (page.value) usePageSeo(seo(page.value));
</script>

<template>
  <ProductView v-if="page?.type === 'Product'" :product="page.product" :trail="page.trail" />
  <CategoryView v-else-if="page?.type === 'Category'" :category="page.category" :trail="page.trail" />
  <BrandView v-else-if="page?.type === 'Brand'" :brand="page.brand" />
  <CmsPageView v-else-if="page?.type === 'Page'" :page="page.page" />
  <PageCategoryView v-else-if="page?.type === 'PageCategory'" :category="page.category" />
  <NewsItemView v-else-if="page?.type === 'NewsItem'" :news="page.news" />
  <NewsListing v-else-if="page?.type === 'NewsCategory'" :title="page.name" :category-id="page.id" />
  <NotFound v-else />
</template>
