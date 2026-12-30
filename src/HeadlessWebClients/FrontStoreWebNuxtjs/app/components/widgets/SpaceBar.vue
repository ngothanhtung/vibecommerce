<script setup lang="ts">
import type { SpaceBarItem } from "#shared/types/store";

/** Small "why shop here" strip: icon or image, title, text. */
defineProps<{ items: SpaceBarItem[] }>();
</script>

<template>
  <section class="py-8">
    <ul class="grid gap-6 border-y border-line py-8 sm:grid-cols-2 lg:grid-cols-4">
      <li v-for="(item, i) in items" :key="i" class="flex items-center gap-4">
        <span v-if="item.icon" class="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            class="size-5"
            aria-hidden="true"
            v-html="item.icon"
          />
        </span>
        <span v-else-if="item.imageUrl" class="relative size-11 shrink-0 overflow-hidden rounded-full"><StoreImage :src="item.imageUrl" alt="" sizes="44px" /></span>
        <div>
          <p v-if="item.title" class="text-sm font-semibold">{{ item.title }}</p>
          <p v-if="item.description" class="text-sm text-muted">{{ item.description }}</p>
        </div>
      </li>
    </ul>
  </section>
</template>
