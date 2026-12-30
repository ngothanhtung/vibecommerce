<script setup lang="ts">
import { ArrowRight } from "@lucide/vue";
import type { Widget } from "#shared/types/store";

/**
 * Renders widgets in their display order, like the WidgetZone view component of the theme shop. A widget placed in
 * several zones comes once per zone (same id), so keys include the zone. `inset`: the zone sits inside a page that
 * already has the page container (category, product, cart), so sections don't add their own.
 */
const props = defineProps<{ widgets: Widget[]; firstHero?: Widget; inset?: boolean }>();
const wrap = computed(() => (props.inset ? "" : "container-page"));
</script>

<template>
  <template v-for="widget in widgets" :key="`${widget.zone}:${widget.id}`">
    <HeroBanner v-if="widget.type === 'HeroWidget'" :hero="widget.content" :first="firstHero !== undefined && widget.id === firstHero.id && widget.zone === firstHero.zone" :wrap="wrap" />
    <CarouselStrip v-else-if="widget.type === 'CarouselWidget'" :items="widget.content.items" :aria-label="widget.name" :class="wrap" />
    <section v-else-if="widget.type === 'ProductWidget' || widget.type === 'SimpleProductWidget'" class="py-10" :class="wrap">
      <h2 class="mb-8 text-3xl font-semibold">{{ widget.name }}</h2>
      <ProductGrid :products="widget.content.products" />
    </section>
    <section v-else-if="widget.type === 'CategoryWidget'" class="py-10" :class="wrap">
      <h2 class="mb-6 text-3xl font-semibold">{{ widget.name }}</h2>
      <NuxtLink :to="`/${widget.content.category.slug}`" class="group relative flex aspect-[16/7] items-end overflow-hidden rounded-2xl bg-brand p-6">
        <StoreImage
          v-if="widget.content.category.thumbnailUrl"
          :src="widget.content.category.thumbnailUrl"
          alt=""
          sizes="(min-width: 1280px) 1216px, 100vw"
          class="transition-transform duration-500 group-hover:scale-105"
        />
        <span class="relative inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 font-semibold text-ink">
          {{ widget.content.category.name }} <ArrowRight class="size-4 transition-transform group-hover:translate-x-1" />
        </span>
      </NuxtLink>
    </section>
    <SpaceBar v-else-if="widget.type === 'SpaceBarWidget'" :items="widget.content.items" :aria-label="widget.name" :class="wrap" />
    <section v-else-if="widget.type === 'RichTextWidget'" class="py-10" :class="wrap" :aria-label="widget.content.showTitle ? undefined : widget.name">
      <div :class="{ 'rounded-2xl bg-brand-soft px-6 py-8 sm:px-10': widget.content.highlight }">
        <div :class="[widget.content.width === 'wide' ? '' : 'mx-auto max-w-3xl', widget.content.align === 'center' ? 'text-center [&_p]:mx-auto' : '']">
          <h2 v-if="widget.content.showTitle" class="mb-4 text-3xl font-semibold">{{ widget.name }}</h2>
          <RichText :html="widget.html" class="[&>:last-child]:mb-0" />
        </div>
      </div>
    </section>
    <section v-else-if="widget.type === 'HtmlWidget'" class="py-10" :class="wrap"><RichText :html="widget.html" /></section>
  </template>
</template>
