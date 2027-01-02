<script setup lang="ts">
import type { NuxtError } from "#app";

const props = defineProps<{ error: NuxtError }>();
const { t, culture, prefix } = useI18n();
const layout = useLayoutData();
const missing = computed(() => props.error.statusCode === 404);
useHead({
  title: () => (missing.value ? t("Page not found") : t("Something went wrong")),
  htmlAttrs: { lang: culture, "data-theme": layout.value?.store.theme ?? undefined, "data-prefix": prefix || undefined },
  meta: [{ name: "robots", content: "noindex" }],
});
const reload = () => window.location.reload();
</script>

<template>
  <NotFound v-if="missing" />
  <div v-else class="container-page flex max-w-xl flex-col items-center py-24 text-center">
    <h1 class="text-3xl font-semibold">{{ t("Something went wrong") }}</h1>
    <p class="mt-3 text-muted">{{ t("Could not reach the store server. Please try again.") }}</p>
    <button type="button" class="btn-primary mt-8" @click="reload">{{ t("Try again") }}</button>
  </div>
</template>
