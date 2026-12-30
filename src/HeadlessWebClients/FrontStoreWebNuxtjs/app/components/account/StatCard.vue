<script setup lang="ts">
defineProps<{ label: string; value: string; note?: string }>();
</script>

<template>
  <div class="card p-5">
    <p class="text-sm text-muted">{{ label }}</p>
    <p class="mt-1 text-xl font-semibold">{{ value }}</p>
    <p v-if="note" class="mt-1 text-sm text-muted">{{ note }}</p>
  </div>
</template>
