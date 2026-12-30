<script setup lang="ts">
import type { NuxtError } from "#app";

const props = defineProps<{ error: NuxtError }>();
const { t, culture, prefix } = useI18n();
const layout = useLayoutData();
const missing = computed(() => props.error.statusCode === 404);
useHead({
  title: () => (missing.value ? t("Không tìm thấy trang") : t("Đã có lỗi xảy ra")),
  htmlAttrs: { lang: culture, "data-theme": layout.value?.store.theme ?? undefined, "data-prefix": prefix || undefined },
  meta: [{ name: "robots", content: "noindex" }],
});
const reload = () => window.location.reload();
</script>

<template>
  <NotFound v-if="missing" />
  <div v-else class="container-page flex max-w-xl flex-col items-center py-24 text-center">
    <h1 class="text-3xl font-semibold">{{ t("Đã có lỗi xảy ra") }}</h1>
    <p class="mt-3 text-muted">{{ t("Không kết nối được tới máy chủ cửa hàng. Vui lòng thử lại.") }}</p>
    <button type="button" class="btn-primary mt-8" @click="reload">{{ t("Thử lại") }}</button>
  </div>
</template>
