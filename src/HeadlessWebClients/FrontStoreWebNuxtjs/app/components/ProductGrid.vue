<script setup lang="ts">
import type { ProductSummary } from "#shared/types/store";

/** The first `eager` products are on screen when the page opens. */
withDefaults(defineProps<{ products: ProductSummary[]; columns?: 3 | 4; eager?: number }>(), { columns: 4, eager: 0 });
</script>

<template>
  <div class="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3" :class="{ 'lg:grid-cols-4': columns === 4 }">
    <ProductCard v-for="(product, i) in products" :key="product.id" :product="product" :eager="i < eager" />
  </div>
</template>
