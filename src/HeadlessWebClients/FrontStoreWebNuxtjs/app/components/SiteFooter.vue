<script setup lang="ts">
const { t } = useI18n();
const layout = useLayoutData();
const year = new Date().getFullYear();
</script>

<template>
  <footer class="mt-20 border-t border-line bg-white">
    <div class="container-page grid gap-10 py-12 sm:grid-cols-2 lg:grid-cols-4">
      <div class="lg:col-span-2">
        <p class="font-display text-2xl font-semibold text-brand">{{ layout.site.name }}</p>
        <p class="mt-3 max-w-sm text-sm leading-6 text-muted">{{ t("Easy shopping, delivered to your door anywhere in the country.") }}</p>
        <NuxtLink to="/news" class="mt-4 inline-block text-sm font-medium text-brand hover:underline">{{ t("News") }}</NuxtLink>
      </div>
      <div v-for="menu in layout.menus" :key="menu.id">
        <p class="text-sm font-semibold uppercase tracking-wider text-muted">{{ menu.name }}</p>
        <ul class="mt-4 space-y-2.5">
          <!-- CMS menu links are storefront paths ("/about-us"), which are this site's addresses too. -->
          <li v-for="item in menu.items" :key="item.id">
            <SmartLink :href="item.link || '/'" class="text-sm text-stone-700 hover:text-brand">{{ item.name }}</SmartLink>
          </li>
        </ul>
      </div>
    </div>
    <div class="border-t border-line py-5 text-center text-xs text-muted">© {{ year }} {{ layout.site.name }}</div>
  </footer>
</template>
