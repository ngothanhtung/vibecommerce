<script setup lang="ts">
import { LoaderCircle } from "@lucide/vue";

defineProps<{ pending: boolean }>();
</script>

<template>
  <button type="submit" class="btn-primary py-3" :disabled="pending">
    <LoaderCircle v-if="pending" class="size-4 animate-spin" />
    <slot />
  </button>
</template>
