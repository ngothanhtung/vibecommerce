<script setup lang="ts">
import { queryText } from "#shared/utils/listing";

/** Link of the password reset email (set FrontStoreApi:PasswordResetUrl to {SITE_URL}/reset-password). */
const { t } = useI18n();
const { call } = useApi();
const { pending, run } = useTask();
const { query } = useRoute();
const email = queryText(query, "email");
const code = queryText(query, "code");
const message = ref<FormMessage>(email && code ? null : { ok: false, text: t("Liên kết đặt lại mật khẩu không hợp lệ.") });
usePageSeo({ title: t("Đặt lại mật khẩu"), index: false });

function submit(e: Event) {
  const { newPassword, confirmPassword } = formValues(e.currentTarget);
  if (newPassword !== confirmPassword) {
    message.value = { ok: false, text: t("Mật khẩu nhập lại không khớp.") };
    return;
  }
  void run(async () => {
    const result = await call("/api/auth/reset-password", { body: { email, code, newPassword } });
    message.value = result.ok ? { ok: true, text: t("Mật khẩu đã được đặt lại.") } : { ok: false, text: result.error };
  });
}
</script>

<template>
  <AuthCard>
    <h1 class="text-3xl font-semibold">{{ t("Đặt lại mật khẩu") }}</h1>
    <FormMessage :message="message" class="mt-8" />
    <NuxtLink v-if="message?.ok" to="/login" class="btn-primary mt-6 w-full">{{ t("Đăng nhập") }}</NuxtLink>
    <form v-else-if="email && code" class="mt-8 space-y-5" method="post" @submit.prevent="submit">
      <p class="text-sm text-muted">{{ email }}</p>
      <TextField :label="t('Mật khẩu mới')" name="newPassword" type="password" required minlength="6" autocomplete="new-password" />
      <TextField :label="t('Nhập lại mật khẩu')" name="confirmPassword" type="password" required minlength="6" autocomplete="new-password" />
      <SubmitButton :pending="pending" class="w-full">{{ t("Đặt lại mật khẩu") }}</SubmitButton>
    </form>
  </AuthCard>
</template>
