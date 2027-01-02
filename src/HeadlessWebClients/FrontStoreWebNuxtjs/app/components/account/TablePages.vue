<script setup lang="ts">
import { ChevronLeft, ChevronRight } from "@lucide/vue";

/** "Page 1/3" with previous and next, at the bottom of a table. */
const props = defineProps<{ page: number; pageSize: number; total: number }>();
const { t } = useI18n();
const route = useRoute();
const pages = computed(() => Math.max(1, Math.ceil(props.total / props.pageSize)));
const to = (page: number) => ({ path: route.path, query: { ...route.query, page: String(page) } });
</script>

<template>
  <nav v-if="pages > 1" class="flex items-center justify-end gap-2 border-t border-line px-5 py-3 text-sm" :aria-label="t('Pages')">
    <span class="text-muted">{{ t("Page {0} of {1}", page, pages) }}</span>
    <NuxtLink v-if="page > 1" class="btn-outline px-2 py-1" :to="to(page - 1)" :aria-label="t('Previous page')"><ChevronLeft class="size-4" /></NuxtLink>
    <NuxtLink v-if="page < pages" class="btn-outline px-2 py-1" :to="to(page + 1)" :aria-label="t('Next page')"><ChevronRight class="size-4" /></NuxtLink>
  </nav>
</template>
