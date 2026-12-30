<script setup lang="ts">
const { t } = useI18n();
const { call } = useApi();
const { pending, run } = useTask();
const message = ref<FormMessage>(null);
usePageSeo({ title: t("Đổi mật khẩu"), index: false });

function submit(e: Event) {
  const form = e.currentTarget as HTMLFormElement;
  const { currentPassword, newPassword, confirmPassword } = formValues(form);
  if (newPassword !== confirmPassword) {
    message.value = { ok: false, text: t("Mật khẩu nhập lại không khớp.") };
    return;
  }
  void run(async () => {
    const result = await call("/api/auth/password", { body: { currentPassword, newPassword } });
    message.value = result.ok ? { ok: true, text: t("Đã đổi mật khẩu.") } : { ok: false, text: result.error };
    if (result.ok) form.reset();
  });
}
</script>

<template>
  <section class="card p-6 sm:p-8">
    <h2 class="font-sans text-lg font-semibold">{{ t("Đổi mật khẩu") }}</h2>
    <form class="mt-6 max-w-lg space-y-5" method="post" @submit.prevent="submit">
      <FormMessage :message="message" />
      <TextField :label="t('Mật khẩu hiện tại')" name="currentPassword" type="password" required autocomplete="current-password" />
      <TextField :label="t('Mật khẩu mới')" name="newPassword" type="password" required minlength="6" autocomplete="new-password" />
      <TextField :label="t('Nhập lại mật khẩu')" name="confirmPassword" type="password" required minlength="6" autocomplete="new-password" />
      <SubmitButton :pending="pending">{{ t("Đổi mật khẩu") }}</SubmitButton>
    </form>
  </section>
</template>
