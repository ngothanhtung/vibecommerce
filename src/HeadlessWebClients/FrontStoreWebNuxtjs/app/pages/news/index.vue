<script setup lang="ts">
const { t } = useI18n();
const { site } = useLayoutData().value;
usePageSeo({ title: t("Tin tức"), description: t("Tin tức và bài viết mới từ {0}.", site.name) });
</script>

<template>
  <NewsListing :title="t('Tin tức')" />
</template>
