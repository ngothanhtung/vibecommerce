<script setup lang="ts">
import { ImageOff, Star } from "@lucide/vue";
import type { ProductSummary } from "#shared/types/store";

const props = defineProps<{ product: ProductSummary; eager?: boolean }>();
const { t } = useI18n();
const ownPrice = useOwnPrices(() => [props.product.id]);
const price = computed(() => ownPrice(props.product.id, props.product.price));
</script>

<template>
  <NuxtLink :to="`/${product.slug}`" class="group block">
    <div class="relative aspect-[4/5] overflow-hidden rounded-2xl bg-stone-100">
      <div class="size-full transition-transform duration-500 group-hover:scale-105">
        <StoreImage v-if="product.thumbnailUrl" :src="product.thumbnailUrl" :alt="product.name" sizes="(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw" :eager="eager" />
        <div v-else class="flex size-full items-center justify-center text-stone-300"><ImageOff class="size-10" /></div>
      </div>
      <span v-if="price.percentOfSaving > 0" class="absolute left-3 top-3 rounded-full bg-accent px-2.5 py-1 text-xs font-semibold text-white">
        -{{ price.percentOfSaving }}%
      </span>
      <span v-if="!product.isAllowToOrder" class="absolute bottom-3 left-3 rounded-full bg-white/90 px-2.5 py-1 text-xs font-medium">{{ t("Out of stock") }}</span>
    </div>
    <div class="mt-3 space-y-1">
      <h3 class="line-clamp-2 font-sans text-sm font-medium text-stone-800 group-hover:text-brand">{{ product.name }}</h3>
      <div class="text-sm"><PriceTag :price="price" :call-for-pricing="product.isCallForPricing" /></div>
      <div v-if="product.reviewsCount > 0 && product.ratingAverage != null" class="flex items-center gap-1 text-xs text-muted">
        <Star class="size-3.5 fill-amber-400 text-amber-400" />
        {{ product.ratingAverage.toFixed(1) }} ({{ product.reviewsCount }})
      </div>
    </div>
  </NuxtLink>
</template>
