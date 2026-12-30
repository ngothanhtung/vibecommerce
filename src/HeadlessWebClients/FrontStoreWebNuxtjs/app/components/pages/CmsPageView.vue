<script setup lang="ts">
import type { CmsPage } from "#shared/types/store";

const props = defineProps<{ page: CmsPage }>();
const { t } = useI18n();
// Page bodies usually start with their own <h1>; only add one when they do not.
const hasHeading = computed(() => /<h1[\s>]/i.test(props.page.body ?? ""));
const categories = computed(() => props.page.categories ?? []);
const section = computed(() => categories.value.at(-1));
// Pages of the same category beside the content (policies, guides…).
const siblings = computed(() => (section.value && (props.page.sectionPages ?? []).length > 1 ? props.page.sectionPages : []));
const crumbs = computed(() => [{ label: t("Trang chủ"), href: "/" }, ...categories.value.map((c) => ({ label: c.name, href: `/${c.slug}` })), { label: props.page.name }]);
</script>

<template>
  <div class="container-page py-10" :class="{ 'max-w-3xl': siblings.length === 0 }">
    <BreadcrumbTrail :items="crumbs" />
    <div :class="siblings.length > 0 ? 'mt-6 grid items-start gap-10 lg:grid-cols-[14rem_minmax(0,1fr)]' : 'mt-4'">
      <nav v-if="siblings.length > 0 && section" aria-labelledby="page-section-title" class="lg:sticky lg:top-28">
        <h2 id="page-section-title" class="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">
          <NuxtLink :to="`/${section.slug}`" class="hover:text-ink">{{ section.name }}</NuxtLink>
        </h2>
        <ul class="grid gap-1">
          <li v-for="item in siblings" :key="item.id">
            <NuxtLink
              :to="`/${item.slug}`"
              :aria-current="item.id === page.id ? 'page' : undefined"
              class="block rounded-lg px-3 py-2 text-sm"
              :class="item.id === page.id ? 'bg-brand-soft font-semibold text-ink' : 'text-stone-600 hover:bg-brand-soft'"
            >
              {{ item.name }}
            </NuxtLink>
          </li>
        </ul>
      </nav>
      <div class="min-w-0 max-w-3xl">
        <h1 v-if="!hasHeading" class="text-4xl font-semibold">{{ page.name }}</h1>
        <article><RichText :html="page.body" :class="{ 'mt-6': !hasHeading }" /></article>
      </div>
    </div>
  </div>
</template>
