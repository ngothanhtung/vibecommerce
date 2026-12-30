<script setup lang="ts">
defineProps<{ n: number; title: string }>();
</script>

<template>
  <section class="card p-6">
    <h2 class="flex items-center gap-3 font-sans text-lg font-semibold">
      <span class="flex size-7 items-center justify-center rounded-full bg-brand text-sm text-white">{{ n }}</span>
      {{ title }}
    </h2>
    <div class="mt-5"><slot /></div>
  </section>
</template>
