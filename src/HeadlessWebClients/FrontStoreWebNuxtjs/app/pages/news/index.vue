<script setup lang="ts">
const { t } = useI18n();
const { site } = useLayoutData().value;
usePageSeo({ title: t("News"), description: t("News and articles from {0}.", site.name) });
</script>

<template>
  <NewsListing :title="t('News')" />
</template>
