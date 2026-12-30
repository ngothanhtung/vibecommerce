<script setup lang="ts">
import { ImageOff } from "@lucide/vue";

/** Small product photo of a cart or order line; give it a size with a class. */
defineProps<{ src: string | null; sizes: string }>();
</script>

<template>
  <div class="relative flex shrink-0 items-center justify-center overflow-hidden bg-stone-100">
    <StoreImage v-if="src" :src="src" alt="" :sizes="sizes" />
    <ImageOff v-else class="size-5 text-stone-300" />
    <slot />
  </div>
</template>
