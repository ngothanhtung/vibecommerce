<script setup lang="ts">
import { ArrowRight, RotateCcw, ShieldCheck, Truck } from "@lucide/vue";
import type { HomeData } from "#shared/types/pages";

/**
 * Home page = hero, then the widgets of the three zones managed in the back office, like the theme shop: HomeFeatured
 * under the hero, HomeMainContent, HomeAfterMainContent. A published HeroWidget in a home zone replaces the built-in
 * hero and shows where it is placed. A store without other widgets gets built-in sections instead.
 */
const { t } = useI18n();
const { get } = useApi();
const { site } = useLayoutData().value;
const { data: home } = await usePageData("home", () => get<HomeData>("/api/home"));

usePageSeo({});
useStructuredData(storeData);

const widgets = computed(() => home.value?.widgets ?? []);
const firstHero = computed(() => widgets.value.find((w) => w.type === "HeroWidget"));
const hasOwn = computed(() => widgets.value.some((w) => w.type !== "HeroWidget"));
const zone = (key: string) => widgets.value.filter((w) => w.zone === key);

const features = [
  { icon: Truck, title: t("Nationwide delivery"), text: t("Track your orders in your account") },
  { icon: RotateCcw, title: t("Easy returns"), text: t("Free size exchange within 7 days") },
  { icon: ShieldCheck, title: t("Secure payment"), text: t("Cash on delivery, MoMo, Ngân Lượng…") },
];
</script>

<template>
  <div v-if="home">
    <section v-if="!firstHero" class="border-b border-line bg-brand-soft">
      <div class="container-page grid items-center gap-10 py-14 md:grid-cols-2 md:py-20">
        <div>
          <p class="text-sm font-semibold uppercase tracking-[0.2em] text-brand">{{ site.name }}</p>
          <h1 class="mt-4 text-4xl font-semibold sm:text-5xl lg:text-6xl">{{ t("The new collection has arrived") }}</h1>
          <p class="mt-5 max-w-md text-lg leading-8 text-stone-600">{{ t("Pick your favourites, check out in a minute and get them delivered to your door.") }}</p>
          <div class="mt-8 flex flex-wrap gap-3">
            <NuxtLink to="/search?sort=newest" class="btn-primary px-7 py-3">{{ t("Shop now") }} <ArrowRight class="size-4" /></NuxtLink>
            <NuxtLink v-if="home.hero.category" :to="`/${home.hero.category.slug}`" class="btn-outline px-7 py-3">{{ home.hero.category.name }}</NuxtLink>
          </div>
        </div>
        <div v-if="home.hero.image" class="relative aspect-[4/3] overflow-hidden rounded-3xl bg-white shadow-sm md:aspect-square lg:aspect-[4/3]">
          <StoreImage :src="home.hero.image" alt="" sizes="(min-width: 768px) 50vw, 100vw" priority />
        </div>
      </div>
    </section>

    <!-- A hero of the store's own comes first, then this strip; the built-in one is followed by it directly. -->
    <WidgetList v-if="firstHero" :widgets="hasOwn ? zone(ZONE.featured) : widgets" :first-hero="firstHero" />
    <section v-if="home.featureStrip" class="container-page grid gap-6 border-b border-line py-8 sm:grid-cols-3">
      <div v-for="feature in features" :key="feature.title" class="flex items-center gap-4">
        <span class="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand"><component :is="feature.icon" class="size-5" /></span>
        <div>
          <p class="text-sm font-semibold">{{ feature.title }}</p>
          <p class="text-sm text-muted">{{ feature.text }}</p>
        </div>
      </div>
    </section>

    <template v-if="hasOwn">
      <WidgetList v-if="!firstHero" :widgets="zone(ZONE.featured)" />
      <div id="products" class="scroll-mt-24"><WidgetList :widgets="zone(ZONE.main)" :first-hero="firstHero" /></div>
      <WidgetList :widgets="zone(ZONE.afterMain)" :first-hero="firstHero" />
    </template>

    <template v-else-if="home.builtIn">
      <section v-if="home.builtIn.categories.length > 0" class="container-page py-14">
        <h2 class="text-3xl font-semibold">{{ t("Featured categories") }}</h2>
        <div class="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <NuxtLink
            v-for="c in home.builtIn.categories"
            :key="c.id"
            :to="`/${c.slug}`"
            class="group relative flex aspect-[4/3] items-end overflow-hidden rounded-2xl p-5"
            :class="c.thumbnailUrl ? 'bg-stone-200' : 'bg-brand hover:bg-brand-hover'"
          >
            <template v-if="c.thumbnailUrl">
              <StoreImage :src="c.thumbnailUrl" alt="" sizes="(min-width: 1024px) 25vw, 50vw" class="transition-transform duration-500 group-hover:scale-105" />
              <div class="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" />
            </template>
            <span class="relative flex items-center gap-2 text-lg font-semibold text-white">
              {{ c.name }} <ArrowRight class="size-4 transition-transform group-hover:translate-x-1" />
            </span>
          </NuxtLink>
        </div>
      </section>

      <section class="container-page py-6">
        <div class="mb-8 flex items-end justify-between">
          <h2 class="text-3xl font-semibold">{{ t("New arrivals") }}</h2>
          <NuxtLink to="/search?sort=newest" class="text-sm font-medium text-brand hover:underline">{{ t("View all") }}</NuxtLink>
        </div>
        <ProductGrid :products="home.builtIn.newest" />
      </section>

      <section v-if="home.builtIn.onSale.length > 0" class="container-page py-14">
        <h2 class="mb-8 text-3xl font-semibold">{{ t("On sale") }}</h2>
        <ProductGrid :products="home.builtIn.onSale" />
      </section>
    </template>
  </div>
</template>
