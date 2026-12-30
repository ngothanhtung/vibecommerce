<script setup lang="ts">
import { Newspaper } from "@lucide/vue";
import type { NewsCategory, NewsSummary, Paged } from "#shared/types/store";
import { formatDate, htmlToText } from "#shared/utils/format";
import { queryPage } from "#shared/utils/listing";

const PAGE_SIZE = 12;

const props = defineProps<{ title: string; categoryId?: number }>();
const { t, culture } = useI18n();
const { get } = useApi();
const { timeZone } = useLayoutData().value.store;
const route = useRoute();
const page = computed(() => queryPage(route.query));

const [{ data: categories }, { data: list }] = await Promise.all([
  usePageData("news-categories", () => get<NewsCategory[]>("/api/store/news-categories")),
  usePageData(`news:${route.path}`, () => get<Paged<NewsSummary>>("/api/store/news", { category: props.categoryId, page: page.value, pageSize: PAGE_SIZE }), { watch: [page] }),
]);
watch(page, () => window.scrollTo({ top: 0 }));

const crumbs = computed(() => [{ label: t("Trang chủ"), href: "/" }, ...(props.categoryId ? [{ label: t("Tin tức"), href: "/news" }] : []), { label: props.title }]);
const pill = (active: boolean) => ["rounded-full px-4 py-1.5 text-sm", active ? "bg-ink text-white" : "border border-line bg-white hover:border-ink"];
</script>

<template>
  <div class="container-page py-10">
    <BreadcrumbTrail :items="crumbs" />
    <h1 class="mt-4 text-4xl font-semibold">{{ title }}</h1>

    <div v-if="categories?.length" class="mt-6 flex flex-wrap gap-2">
      <NuxtLink to="/news" :class="pill(!categoryId)">{{ t("Tất cả") }}</NuxtLink>
      <NuxtLink v-for="c in categories" :key="c.id" :to="`/${c.slug}`" :class="pill(categoryId === c.id)">{{ c.name }}</NuxtLink>
    </div>

    <template v-if="list">
      <div v-if="list.items.length === 0" class="card mt-10 flex flex-col items-center gap-3 px-6 py-16 text-center text-muted">
        <Newspaper class="size-10" />
        <p>{{ t("Chưa có bài viết nào.") }}</p>
      </div>
      <div v-else class="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
        <NuxtLink v-for="n in list.items" :key="n.id" :to="`/${n.slug}`" class="group">
          <div class="relative aspect-video overflow-hidden rounded-2xl bg-stone-100">
            <StoreImage
              v-if="n.thumbnailUrl"
              :src="n.thumbnailUrl"
              alt=""
              sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
              class="transition-transform duration-500 group-hover:scale-105"
            />
          </div>
          <time class="mt-4 block text-xs text-muted" :datetime="n.publishedOn">{{ formatDate(n.publishedOn, culture, timeZone) }}</time>
          <h2 class="mt-1 text-xl font-semibold group-hover:text-brand">{{ n.name }}</h2>
          <p v-if="n.shortContent" class="mt-2 line-clamp-3 text-sm leading-6 text-muted">{{ htmlToText(n.shortContent) }}</p>
        </NuxtLink>
      </div>
      <PageNumbers :page="list.page" :page-size="list.pageSize" :total="list.total" />
    </template>
  </div>
</template>
