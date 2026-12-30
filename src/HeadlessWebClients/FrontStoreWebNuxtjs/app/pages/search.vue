<script setup lang="ts">
import { queryText } from "#shared/utils/listing";

const { t } = useI18n();
const route = useRoute();
const q = computed(() => queryText(route.query, "q").trim());
usePageSeo({ title: t("Tìm kiếm"), index: false });
</script>

<template>
  <div class="container-page py-10">
    <BreadcrumbTrail :items="[{ label: t('Trang chủ'), href: '/' }, { label: t('Tìm kiếm') }]" />
    <h1 class="mb-10 mt-4 text-4xl font-semibold">{{ q ? t("Kết quả cho “{0}”", q) : t("Tất cả sản phẩm") }}</h1>
    <ProductListing :scope="{ q: q || undefined }" />
  </div>
</template>
