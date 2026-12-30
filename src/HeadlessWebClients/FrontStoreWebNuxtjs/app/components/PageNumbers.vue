<script setup lang="ts">
import { ChevronLeft, ChevronRight } from "@lucide/vue";

/** Page links keeping the other query parameters. */
const props = defineProps<{ page: number; pageSize: number; total: number }>();
const route = useRoute();
const pages = computed(() => Math.ceil(props.total / props.pageSize));
const numbers = computed(() => Array.from({ length: pages.value }, (_, i) => i + 1).filter((n) => n === 1 || n === pages.value || Math.abs(n - props.page) <= 1));
const to = (page: number) => ({ path: route.path, query: { ...route.query, page: page > 1 ? String(page) : undefined } });
const cell = "flex size-10 items-center justify-center rounded-full text-sm";
</script>

<template>
  <nav v-if="pages > 1" class="mt-12 flex items-center justify-center gap-1" aria-label="Pagination">
    <NuxtLink v-if="page > 1" :to="to(page - 1)" :class="cell" class="hover:bg-stone-100" aria-label="Previous"><ChevronLeft class="size-4" /></NuxtLink>
    <span v-for="(n, i) in numbers" :key="n" class="flex items-center gap-1">
      <span v-if="i > 0 && n - numbers[i - 1]! > 1" class="px-1 text-muted">…</span>
      <NuxtLink :to="to(n)" :aria-current="n === page ? 'page' : undefined" :class="[cell, n === page ? 'bg-ink font-medium text-white' : 'hover:bg-stone-100']">{{ n }}</NuxtLink>
    </span>
    <NuxtLink v-if="page < pages" :to="to(page + 1)" :class="cell" class="hover:bg-stone-100" aria-label="Next"><ChevronRight class="size-4" /></NuxtLink>
  </nav>
</template>
