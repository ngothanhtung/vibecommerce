<script setup lang="ts">
import { Heart, LoaderCircle, Trash2 } from "@lucide/vue";
import type { WishListItem } from "#shared/types/store";

const { t } = useI18n();
const { get, call } = useApi();
usePageSeo({ title: t("Wishlist"), index: false });
const { data: items } = await usePageData("wishlist", () => get<WishListItem[]>("/api/shop/wishlist"));

const removing = ref<number | null>(null);
const error = ref<string | null>(null);
async function remove(productId: number) {
  removing.value = productId;
  const result = await call(`/api/shop/wishlist/items/${productId}`, { method: "DELETE" });
  removing.value = null;
  error.value = result.ok ? null : result.error;
  if (result.ok) items.value = items.value?.filter((i) => i.productId !== productId);
}
</script>

<template>
  <div class="container-page py-10">
    <h1 class="text-4xl font-semibold">{{ t("Wishlist") }}</h1>
    <p v-if="error" class="alert-error mt-6" role="alert">{{ error }}</p>
    <div v-if="!items?.length" class="card mt-8 flex flex-col items-center gap-4 px-6 py-20 text-center">
      <Heart class="size-12 text-stone-300" />
      <p class="text-muted">{{ t("You have not saved any products yet.") }}</p>
      <NuxtLink to="/search" class="btn-primary">{{ t("Explore products") }}</NuxtLink>
    </div>
    <ul v-else class="mt-8 grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4">
      <li v-for="item in items" :key="item.productId">
        <NuxtLink :to="`/${item.slug}`" class="group block">
          <ThumbnailImage :src="item.thumbnailUrl" sizes="(min-width: 1024px) 25vw, 50vw" class="aspect-[4/5] rounded-2xl" />
          <p class="mt-3 line-clamp-2 text-sm font-medium group-hover:text-brand">{{ item.name }}</p>
        </NuxtLink>
        <p class="mt-1 text-sm font-semibold">{{ item.priceText }}</p>
        <button type="button" class="mt-2 flex items-center gap-1.5 text-xs text-muted hover:text-danger" :disabled="removing !== null" @click="remove(item.productId)">
          <LoaderCircle v-if="removing === item.productId" class="size-3.5 animate-spin" />
          <Trash2 v-else class="size-3.5" />
          {{ t("Remove from list") }}
        </button>
      </li>
    </ul>
  </div>
</template>
