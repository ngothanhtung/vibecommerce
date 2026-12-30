<script setup lang="ts">
import { ArrowRight, ChevronRight } from "@lucide/vue";
import type { PageCategory } from "#shared/types/store";

/** /{slug} of a CMS page category: subcategories, then its published pages. */
defineProps<{ category: PageCategory }>();
const { t } = useI18n();
</script>

<template>
  <div class="container-page py-10">
    <BreadcrumbTrail :items="[{ label: t('Trang chủ'), href: '/' }, ...category.parents.map((p) => ({ label: p.name, href: `/${p.slug}` })), { label: category.name }]" />
    <header class="mt-4 max-w-3xl">
      <h1 class="text-4xl font-semibold">{{ category.name }}</h1>
      <p v-if="category.description" class="mt-3 whitespace-pre-line text-lg text-stone-600">{{ category.description }}</p>
    </header>

    <section v-if="category.children.length > 0" aria-labelledby="page-category-children" class="mt-10">
      <h2 id="page-category-children" class="text-xl font-semibold">{{ t("Mục con") }}</h2>
      <ul class="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <li v-for="child in category.children" :key="child.id">
          <NuxtLink :to="`/${child.slug}`" class="flex items-center justify-between gap-3 rounded-2xl border border-line p-4 font-semibold hover:border-brand hover:text-brand">
            {{ child.name }} <ChevronRight class="size-4" />
          </NuxtLink>
        </li>
      </ul>
    </section>

    <ul v-if="category.pages.length > 0" class="mt-10 max-w-3xl divide-y divide-line border-y border-line">
      <li v-for="page in category.pages" :key="page.id">
        <NuxtLink :to="`/${page.slug}`" class="flex items-center justify-between gap-3 py-4 font-medium hover:text-brand">{{ page.name }} <ArrowRight class="size-4" /></NuxtLink>
      </li>
    </ul>
    <p v-else-if="category.children.length === 0" class="mt-10 text-muted">{{ t("Chuyên mục này chưa có trang nào.") }}</p>
  </div>
</template>
