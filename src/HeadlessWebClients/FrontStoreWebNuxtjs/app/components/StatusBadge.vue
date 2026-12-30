<script setup lang="ts">
import type { StatusLabel } from "~/utils/statuses";

/** `known`: one of the tables of utils/statuses.ts; a status added later shows its name. */
const props = defineProps<{ status: string | number; known: Record<string, StatusLabel>; name?: string }>();
const { t } = useI18n();
const label = computed(() => props.known[props.status]);
</script>

<template>
  <span class="inline-flex rounded-full px-2.5 py-1 text-xs font-medium" :class="label?.tone ?? 'bg-stone-100 text-stone-600'">{{ label ? t(label.label) : (name ?? status) }}</span>
</template>
