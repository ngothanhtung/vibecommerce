<script setup lang="ts">
import type { Profile } from "#shared/types/store";

const { t } = useI18n();
const { call } = useApi();
const { pending, run } = useTask();
const message = ref<FormMessage>(null);
usePageSeo({ title: t("Tài khoản"), index: false });
/** Loaded by the frame (account.vue). */
const { data: profile } = useNuxtData<Profile>("profile");

function submit(e: Event) {
  const { fullName, phoneNumber } = formValues(e.currentTarget);
  void run(async () => {
    const result = await call<Profile>("/api/shop/me", { method: "PUT", body: { fullName, phoneNumber } });
    if (result.ok) profile.value = result.data;
    message.value = result.ok ? { ok: true, text: t("Đã lưu thay đổi.") } : { ok: false, text: result.error };
  });
}
</script>

<template>
  <section v-if="profile" class="card p-6 sm:p-8">
    <h2 class="font-sans text-lg font-semibold">{{ t("Thông tin cá nhân") }}</h2>
    <form class="mt-6 max-w-lg space-y-5" method="post" @submit.prevent="submit">
      <FormMessage :message="message" />
      <TextField :label="t('Email')" name="email" :value="profile.email" disabled />
      <TextField :label="t('Họ tên')" name="fullName" :value="profile.fullName" required autocomplete="name" />
      <TextField :label="t('Số điện thoại')" name="phoneNumber" type="tel" :value="profile.phoneNumber" autocomplete="tel" />
      <SubmitButton :pending="pending">{{ t("Lưu thay đổi") }}</SubmitButton>
    </form>
  </section>
</template>
