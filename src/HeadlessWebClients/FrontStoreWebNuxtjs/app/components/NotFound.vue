<script setup lang="ts">
const { t, prefix } = useI18n();
const event = useRequestEvent();
if (event) setResponseStatus(event, 404);
useHead({ title: t("Không tìm thấy trang"), meta: [{ name: "robots", content: "noindex" }] });
</script>

<template>
  <div class="container-page flex max-w-xl flex-col items-center py-24 text-center">
    <p class="font-display text-7xl font-semibold text-brand">404</p>
    <h1 class="mt-4 text-3xl font-semibold">{{ t("Không tìm thấy trang") }}</h1>
    <p class="mt-3 text-muted">{{ t("Trang bạn tìm không tồn tại hoặc đã bị gỡ.") }}</p>
    <a :href="prefix || '/'" class="btn-primary mt-8">{{ t("Về trang chủ") }}</a>
  </div>
</template>
