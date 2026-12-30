<script setup lang="ts">
import type { Brand } from "#shared/types/store";

defineProps<{ brand: Brand }>();
const { t } = useI18n();
</script>

<template>
  <div class="container-page py-10">
    <BreadcrumbTrail :items="[{ label: t('Trang chủ'), href: '/' }, { label: t('Thương hiệu') }, { label: brand.name }]" />
    <h1 class="mt-4 text-4xl font-semibold">{{ brand.name }}</h1>
    <RichText v-if="brand.description" :html="brand.description" class="mt-4 max-w-3xl" />
    <div class="mt-10"><ProductListing :scope="{ brand: brand.id }" /></div>
  </div>
</template>
