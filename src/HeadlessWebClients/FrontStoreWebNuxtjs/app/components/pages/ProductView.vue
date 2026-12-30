<script setup lang="ts">
import type { PageLink, ProductDetail } from "#shared/types/store";

const props = defineProps<{ product: ProductDetail; trail: PageLink[] }>();
const { t } = useI18n();
useStructuredData((page) => productData(props.product, page));
const crumbs = computed(() => [{ label: t("Trang chủ"), href: "/" }, ...props.trail.map((c) => ({ label: c.name, href: `/${c.slug}` })), { label: props.product.name }]);
const related = computed(() => {
  const { relatedProducts, crossSellProducts } = props.product;
  return [...relatedProducts, ...crossSellProducts.filter((c) => !relatedProducts.some((r) => r.id === c.id))].slice(0, 8);
});
</script>

<template>
  <div class="container-page py-10">
    <BreadcrumbTrail :items="crumbs" />
    <div class="mt-6"><ProductPurchase :product="product" /></div>

    <div class="mt-16 grid gap-12 lg:grid-cols-[2fr_1fr]">
      <section v-if="product.description">
        <h2 class="mb-4 text-2xl font-semibold">{{ t("Mô tả sản phẩm") }}</h2>
        <RichText :html="product.description" />
      </section>
      <section v-if="product.specification || product.attributes.length > 0">
        <h2 class="mb-4 text-2xl font-semibold">{{ t("Thông số") }}</h2>
        <dl v-if="product.attributes.length > 0" class="mb-4 divide-y divide-line text-sm">
          <div v-for="a in product.attributes" :key="a.name" class="flex gap-4 py-2">
            <dt class="w-1/3 font-medium">{{ a.name }}</dt>
            <dd class="flex-1 text-stone-600">{{ a.value }}</dd>
          </div>
        </dl>
        <RichText v-if="product.specification" :html="product.specification" />
      </section>
    </div>

    <WidgetSlot :zone="ZONE.productAfterDetails" inset />

    <section v-if="related.length > 0" class="mt-20">
      <h2 class="mb-8 text-3xl font-semibold">{{ t("Có thể bạn cũng thích") }}</h2>
      <ProductGrid :products="related" />
    </section>
  </div>
</template>
