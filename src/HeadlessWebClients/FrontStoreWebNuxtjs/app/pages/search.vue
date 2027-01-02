<script setup lang="ts">
import { queryText } from "#shared/utils/listing";

const { t } = useI18n();
const route = useRoute();
const q = computed(() => queryText(route.query, "q").trim());
usePageSeo({ title: t("Search"), index: false });
</script>

<template>
  <div class="container-page py-10">
    <BreadcrumbTrail :items="[{ label: t('Home'), href: '/' }, { label: t('Search') }]" />
    <h1 class="mb-10 mt-4 text-4xl font-semibold">{{ q ? t("Results for “{0}”", q) : t("All products") }}</h1>
    <ProductListing :scope="{ q: q || undefined }" />
  </div>
</template>
