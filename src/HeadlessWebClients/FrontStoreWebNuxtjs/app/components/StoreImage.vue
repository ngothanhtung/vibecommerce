<script setup lang="ts">
import { imageSrcset, imageUrl } from "#shared/utils/images";

/**
 * An image of the store in the size and format the browser needs (server/routes/_img). It fills its parent, which must be
 * `relative` and have a size. `priority`: the main image of the page (one per page), loaded before anything else; `eager`:
 * on screen when the page opens. The others wait until they come near the screen.
 */
const props = defineProps<{ src: string; alt: string; sizes: string; priority?: boolean; eager?: boolean }>();
const { media } = useLayoutData().value.site;
const srcset = computed(() => imageSrcset(props.src, props.sizes, media));
const url = computed(() => imageUrl(props.src, 828, media));

if (import.meta.server && props.priority) {
  useHead({
    link: [{ rel: "preload", as: "image", href: srcset.value ? undefined : url.value, imagesrcset: srcset.value, imagesizes: srcset.value ? props.sizes : undefined, fetchpriority: "high" }],
  });
}
</script>

<template>
  <img
    :src="url"
    :srcset="srcset"
    :sizes="srcset && sizes"
    :alt="alt"
    :loading="priority || eager ? undefined : 'lazy'"
    :fetchpriority="priority || eager ? 'high' : undefined"
    decoding="async"
    class="absolute inset-0 size-full object-cover"
  />
</template>
