<script setup lang="ts">
/** Storefront paths ("/thoi-trang-nu") open in the app; absolute URLs as plain links. */
defineProps<{ href: string }>();
</script>

<template>
  <NuxtLink v-if="isSitePath(href)" :to="href === '/' ? { path: '/' } : href"><slot /></NuxtLink>
  <a v-else :href="href"><slot /></a>
</template>
