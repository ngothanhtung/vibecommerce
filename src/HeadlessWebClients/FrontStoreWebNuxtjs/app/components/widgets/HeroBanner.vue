<script setup lang="ts">
import { ArrowRight } from "@lucide/vue";
import type { HeroContent } from "#shared/types/store";

/**
 * Home page banner managed in the back office ("Banner đầu trang (hero)"). The home page shows it instead of its
 * built-in hero; the first one on the page gets the h1 and the image loaded first.
 */
defineProps<{ hero: HeroContent; first?: boolean; wrap?: string }>();
</script>

<template>
  <section class="border-b border-line bg-brand-soft">
    <div class="grid items-center gap-10 py-14 md:py-20" :class="[wrap, { 'md:grid-cols-2': hero.imageUrl }]">
      <div>
        <p v-if="hero.kicker" class="text-sm font-semibold uppercase tracking-[0.2em] text-brand">{{ hero.kicker }}</p>
        <component :is="first ? 'h1' : 'h2'" class="mt-4 text-4xl font-semibold sm:text-5xl lg:text-6xl">{{ hero.title }}</component>
        <p v-if="hero.description" class="mt-5 max-w-md whitespace-pre-line text-lg leading-8 text-stone-600">{{ hero.description }}</p>
        <div v-if="hero.buttons.length > 0" class="mt-8 flex flex-wrap gap-3">
          <SmartLink v-for="(button, i) in hero.buttons" :key="`${button.url}-${i}`" :href="button.url" class="px-7 py-3" :class="i === 0 ? 'btn-primary' : 'btn-outline'">
            {{ button.text }}
            <ArrowRight v-if="i === 0" class="size-4" />
          </SmartLink>
        </div>
      </div>
      <div v-if="hero.imageUrl" class="relative aspect-[4/3] overflow-hidden rounded-3xl bg-white shadow-sm md:aspect-square lg:aspect-[4/3]">
        <StoreImage :src="hero.imageUrl" alt="" sizes="(min-width: 768px) 50vw, 100vw" :priority="first" />
      </div>
    </div>
  </section>
</template>
