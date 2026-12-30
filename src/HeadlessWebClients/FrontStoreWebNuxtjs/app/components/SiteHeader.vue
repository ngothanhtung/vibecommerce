<script setup lang="ts">
import { ChevronDown, Heart, ShoppingBag, User } from "@lucide/vue";
import { logoOf } from "#shared/utils/theme";

const { t } = useI18n();
const layout = useLayoutData();
const { count } = useCartCount();
</script>

<template>
  <header class="sticky top-0 z-40 border-b border-line bg-white/90 backdrop-blur">
    <div class="container-page flex min-h-16 items-center gap-4">
      <MobileMenu :categories="layout.categories" />
      <NuxtLink :to="{ path: '/' }" class="flex shrink-0 items-center gap-2 font-display text-2xl font-semibold tracking-tight text-brand">
        <img :src="logoOf(layout.store)" alt="" width="32" height="32" class="hidden sm:block" />
        {{ layout.site.name }}
      </NuxtLink>

      <nav class="ml-2 hidden min-w-0 flex-wrap items-center xl:flex" :aria-label="t('Danh mục')">
        <div v-for="c in layout.categories" :key="c.id" class="group relative">
          <NuxtLink
            :to="`/${c.slug}`"
            class="flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100 hover:text-ink"
          >
            {{ c.name }}
            <ChevronDown v-if="c.children.length > 0" class="size-3.5 opacity-60" />
          </NuxtLink>
          <div
            v-if="c.children.length > 0"
            class="invisible absolute left-0 top-full z-50 min-w-52 pt-2 opacity-0 transition group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100"
          >
            <div class="card p-2 shadow-lg">
              <NuxtLink v-for="child in c.children" :key="child.id" :to="`/${child.slug}`" class="block rounded-lg px-3 py-2 text-sm hover:bg-stone-100">
                {{ child.name }}
              </NuxtLink>
            </div>
          </div>
        </div>
      </nav>

      <!-- The search box gives way to the menu first: category names differ in length per language. -->
      <div class="flex flex-1 items-center justify-end gap-1">
        <SearchBox class="hidden min-w-32 max-w-64 flex-1 md:block" />
        <LanguageSwitcher v-if="layout.store.cultures.length > 1" />
        <CurrencySwitcher v-if="layout.store.currencies.length > 1" />
        <NuxtLink to="/account" class="btn-ghost hidden sm:inline-flex" :aria-label="t('Tài khoản')"><User class="size-5" /></NuxtLink>
        <NuxtLink to="/wishlist" class="btn-ghost hidden sm:inline-flex" :aria-label="t('Yêu thích')"><Heart class="size-5" /></NuxtLink>
        <NuxtLink to="/cart" class="btn-ghost relative" :aria-label="t('Giỏ hàng')">
          <ShoppingBag class="size-5" />
          <span
            v-if="count > 0"
            class="absolute -right-0.5 -top-0.5 flex size-5 items-center justify-center rounded-full bg-accent text-[11px] font-semibold text-white"
          >
            {{ count > 99 ? "99+" : count }}
          </span>
        </NuxtLink>
      </div>
    </div>
    <div class="container-page pb-3 md:hidden">
      <SearchBox />
    </div>
  </header>
</template>
