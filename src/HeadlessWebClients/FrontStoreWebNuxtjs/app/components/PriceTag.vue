<script setup lang="ts">
import type { Price } from "#shared/types/store";

defineProps<{ price: Price; callForPricing?: boolean; large?: boolean }>();
const { t } = useI18n();
</script>

<template>
  <span v-if="callForPricing" class="font-medium text-brand">{{ t("Call for price") }}</span>
  <span v-else class="flex flex-wrap items-baseline gap-x-2">
    <span :class="large ? 'text-2xl font-semibold' : 'font-semibold'">{{ price.priceText }}</span>
    <span v-if="price.oldPriceText" class="text-sm text-muted line-through">{{ price.oldPriceText }}</span>
  </span>
</template>
