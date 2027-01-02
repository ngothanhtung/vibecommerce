<script setup lang="ts">
const { t } = useI18n();
const { call } = useApi();
const { pending, run } = useTask();
const message = ref<FormMessage>(null);
usePageSeo({ title: t("Change password"), index: false });

function submit(e: Event) {
  const form = e.currentTarget as HTMLFormElement;
  const { currentPassword, newPassword, confirmPassword } = formValues(form);
  if (newPassword !== confirmPassword) {
    message.value = { ok: false, text: t("The passwords do not match.") };
    return;
  }
  void run(async () => {
    const result = await call("/api/auth/password", { body: { currentPassword, newPassword } });
    message.value = result.ok ? { ok: true, text: t("Password changed.") } : { ok: false, text: result.error };
    if (result.ok) form.reset();
  });
}
</script>

<template>
  <section class="card p-6 sm:p-8">
    <h2 class="font-sans text-lg font-semibold">{{ t("Change password") }}</h2>
    <form class="mt-6 max-w-lg space-y-5" method="post" @submit.prevent="submit">
      <FormMessage :message="message" />
      <TextField :label="t('Current password')" name="currentPassword" type="password" required autocomplete="current-password" />
      <TextField :label="t('New password')" name="newPassword" type="password" required minlength="6" autocomplete="new-password" />
      <TextField :label="t('Confirm password')" name="confirmPassword" type="password" required minlength="6" autocomplete="new-password" />
      <SubmitButton :pending="pending">{{ t("Change password") }}</SubmitButton>
    </form>
  </section>
</template>
