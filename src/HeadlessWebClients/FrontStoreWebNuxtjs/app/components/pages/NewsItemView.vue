<script setup lang="ts">
import type { NewsItem } from "#shared/types/store";
import { formatDate } from "#shared/utils/format";

const props = defineProps<{ news: NewsItem }>();
const { t, culture } = useI18n();
const { timeZone } = useLayoutData().value.store;
useStructuredData((page) => newsData(props.news, page));
</script>

<template>
  <div class="container-page max-w-3xl py-10">
    <BreadcrumbTrail :items="[{ label: t('Trang chủ'), href: '/' }, { label: t('Tin tức'), href: '/news' }, { label: news.name }]" />
    <h1 class="mt-4 text-4xl font-semibold">{{ news.name }}</h1>
    <div class="mt-3 flex flex-wrap items-center gap-3 text-sm text-muted">
      <time :datetime="news.publishedOn">{{ formatDate(news.publishedOn, culture, timeZone) }}</time>
      <NuxtLink v-for="c in news.categories" :key="c.id" :to="`/${c.slug}`" class="rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-medium text-brand">{{ c.name }}</NuxtLink>
    </div>
    <div v-if="news.thumbnailUrl" class="relative mt-8 aspect-video overflow-hidden rounded-2xl bg-stone-100">
      <StoreImage :src="news.thumbnailUrl" alt="" sizes="(min-width: 768px) 768px, 100vw" priority />
    </div>
    <RichText v-if="news.shortContent" :html="news.shortContent" class="mt-8 text-lg leading-8 text-stone-600 [&>:last-child]:mb-0" />
    <article><RichText :html="news.fullContent" class="mt-6" /></article>
  </div>
</template>
