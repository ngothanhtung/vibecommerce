<script setup lang="ts">
import type { LayoutData } from "#shared/types/pages";
import { logoOf, themeOf } from "#shared/utils/theme";

const { get } = useApi();
const { culture, prefix } = useI18n();
const layout = useLayoutData();
await callOnce("layout", async () => {
  layout.value = await get<LayoutData>("/api/layout");
});

const { site, store } = layout.value;
useHead({
  titleTemplate: (title) => (title ? `${title} | ${site.name}` : site.name),
  htmlAttrs: { lang: culture, "data-theme": themeOf(store), "data-prefix": prefix || undefined },
  bodyAttrs: { class: "min-h-screen" },
  link: [{ rel: "icon", type: "image/svg+xml", href: logoOf(store) }],
});

const cart = useCartCount();
onMounted(cart.load);
</script>

<template>
  <div class="flex min-h-screen flex-col">
    <NuxtLoadingIndicator color="var(--color-brand)" :height="2" />
    <SiteHeader />
    <main class="flex-1">
      <NuxtPage />
    </main>
    <WidgetList :widgets="layout.footerWidgets" />
    <SiteFooter />
  </div>
</template>
