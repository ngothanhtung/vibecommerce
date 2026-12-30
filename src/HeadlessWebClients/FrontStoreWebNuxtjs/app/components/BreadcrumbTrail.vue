<script setup lang="ts">
import { ChevronRight } from "@lucide/vue";
import type { Crumb } from "~/utils/structured-data";

const props = defineProps<{ items: Crumb[] }>();
useStructuredData((page) => breadcrumbData(props.items, page));
</script>

<template>
  <nav aria-label="Breadcrumb" class="text-sm text-muted">
    <ol class="flex flex-wrap items-center gap-1.5">
      <li v-for="(item, i) in items" :key="i" class="flex items-center gap-1.5">
        <ChevronRight v-if="i > 0" class="size-3.5" />
        <NuxtLink v-if="item.href" :to="{ path: item.href }" class="hover:text-ink">{{ item.label }}</NuxtLink>
        <span v-else class="text-ink">{{ item.label }}</span>
      </li>
    </ol>
  </nav>
</template>
