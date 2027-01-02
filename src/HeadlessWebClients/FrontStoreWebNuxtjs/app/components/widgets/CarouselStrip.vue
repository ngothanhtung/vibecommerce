<script setup lang="ts">
import type { CarouselSlide } from "#shared/types/store";

/** Lookbook panels, swipeable on phones (scroll-snap), three across on desktops. */
defineProps<{ items: CarouselSlide[] }>();
const { t } = useI18n();
</script>

<template>
  <section class="py-10">
    <ul class="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
      <li
        v-for="(slide, i) in items"
        :key="`${slide.imageUrl}-${i}`"
        class="relative w-[85%] shrink-0 snap-start overflow-hidden rounded-2xl bg-ink md:w-[calc(50%-0.5rem)] lg:w-[calc(33.333%-0.667rem)]"
      >
        <StoreImage :src="slide.imageUrl" alt="" sizes="(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 85vw" />
        <div class="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" aria-hidden="true" />
        <div class="relative flex min-h-[26rem] flex-col justify-end gap-2 p-6 text-white">
          <p v-if="slide.subCaption" class="text-sm text-white/85">{{ slide.subCaption }}</p>
          <h2 v-if="slide.caption" class="max-w-[14ch] text-4xl font-semibold text-white">{{ slide.caption }}</h2>
          <SmartLink v-if="slide.targetUrl" :href="slide.targetUrl" class="btn mt-3 self-start bg-white text-ink hover:bg-brand-soft">
            {{ slide.linkText || t("See the collection") }}
          </SmartLink>
        </div>
      </li>
    </ul>
  </section>
</template>
