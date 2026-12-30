<script setup lang="ts">
import type { CategoryDetail, PageLink } from "#shared/types/store";

const props = defineProps<{ category: CategoryDetail; trail: PageLink[] }>();
const { t } = useI18n();
const crumbs = computed(() => [{ label: t("Trang chủ"), href: "/" }, ...props.trail.map((c) => (c.id === props.category.id ? { label: c.name } : { label: c.name, href: `/${c.slug}` }))]);
</script>

<template>
  <div class="container-page py-10">
    <BreadcrumbTrail :items="crumbs" />
    <h1 class="mt-4 text-4xl font-semibold">{{ category.name }}</h1>
    <RichText v-if="category.description" :html="category.description" class="mt-4 max-w-3xl" />
    <WidgetSlot :zone="ZONE.categoryTop" inset />
    <div class="mt-10"><ProductListing :scope="{ category: category.id }" /></div>
    <WidgetSlot :zone="ZONE.categoryBottom" inset />
  </div>
</template>
