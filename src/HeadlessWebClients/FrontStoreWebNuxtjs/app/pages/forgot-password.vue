<script setup lang="ts">
const { t } = useI18n();
const { call } = useApi();
const { pending, run } = useTask();
const message = ref<FormMessage>(null);
usePageSeo({ title: t("Forgot password"), index: false });

function submit(e: Event) {
  const { email } = formValues(e.currentTarget);
  void run(async () => {
    const result = await call("/api/auth/forgot-password", { body: { email } });
    message.value = result.ok
      ? { ok: true, text: t("If this email has an account, we have sent password reset instructions. Please check your inbox.") }
      : { ok: false, text: result.error };
  });
}
</script>

<template>
  <AuthCard>
    <h1 class="text-3xl font-semibold">{{ t("Forgot password") }}</h1>
    <FormMessage :message="message" class="mt-8" />
    <form v-if="!message?.ok" class="mt-8 space-y-5" method="post" @submit.prevent="submit">
      <p class="text-sm text-muted">{{ t("Enter your email and we will send you a link to reset your password.") }}</p>
      <TextField :label="t('Email')" name="email" type="email" required autocomplete="email" />
      <SubmitButton :pending="pending" class="w-full">{{ t("Send link") }}</SubmitButton>
    </form>
    <p class="mt-8 text-center text-sm">
      <NuxtLink to="/login" class="text-brand hover:underline">{{ t("Back to sign in") }}</NuxtLink>
    </p>
  </AuthCard>
</template>
