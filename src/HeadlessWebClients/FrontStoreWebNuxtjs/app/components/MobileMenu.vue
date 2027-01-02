<script setup lang="ts">
import { Heart, Menu, User, X } from "@lucide/vue";
import type { MenuCategory } from "#shared/types/pages";

defineProps<{ categories: MenuCategory[] }>();
const { t } = useI18n();
const open = ref(false);
// Going to another page closes it.
useRouter().afterEach(() => {
  open.value = false;
});
</script>

<template>
  <div class="xl:hidden">
    <button type="button" class="btn-ghost -ml-3" :aria-label="t('Open menu')" @click="open = true"><Menu class="size-5" /></button>
    <!-- The header's blur would make it the frame of anything `fixed` inside. -->
    <Teleport to="body">
      <div v-if="open" class="fixed inset-0 z-50" role="dialog" aria-modal="true" :aria-label="t('Categories')" @keydown.esc="open = false">
        <div class="absolute inset-0 bg-black/30" @click="open = false" />
        <div class="absolute inset-y-0 left-0 flex w-80 max-w-[85%] flex-col bg-white shadow-xl">
          <div class="flex h-16 items-center justify-between border-b border-line px-4">
            <span class="font-medium">{{ t("Categories") }}</span>
            <button type="button" class="btn-ghost" :aria-label="t('Close')" @click="open = false"><X class="size-5" /></button>
          </div>
          <nav class="flex-1 overflow-y-auto p-2">
            <div v-for="c in categories" :key="c.id">
              <NuxtLink :to="`/${c.slug}`" class="block rounded-lg px-3 py-2.5 font-medium hover:bg-stone-100" @click="open = false">{{ c.name }}</NuxtLink>
              <NuxtLink
                v-for="child in c.children"
                :key="child.id"
                :to="`/${child.slug}`"
                class="block rounded-lg py-2 pl-7 pr-3 text-sm text-stone-600 hover:bg-stone-100"
                @click="open = false"
              >
                {{ child.name }}
              </NuxtLink>
            </div>
          </nav>
          <div class="grid grid-cols-2 gap-2 border-t border-line p-3">
            <NuxtLink to="/account" class="btn-outline" @click="open = false"><User class="size-4" /> {{ t("Account") }}</NuxtLink>
            <NuxtLink to="/wishlist" class="btn-outline" @click="open = false"><Heart class="size-4" /> {{ t("Wishlist") }}</NuxtLink>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>
