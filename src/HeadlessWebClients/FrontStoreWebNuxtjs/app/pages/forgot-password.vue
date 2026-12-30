<script setup lang="ts">
const { t } = useI18n();
const { call } = useApi();
const { pending, run } = useTask();
const message = ref<FormMessage>(null);
usePageSeo({ title: t("Quên mật khẩu"), index: false });

function submit(e: Event) {
  const { email } = formValues(e.currentTarget);
  void run(async () => {
    const result = await call("/api/auth/forgot-password", { body: { email } });
    message.value = result.ok
      ? { ok: true, text: t("Nếu email tồn tại, chúng tôi đã gửi hướng dẫn đặt lại mật khẩu. Vui lòng kiểm tra hộp thư.") }
      : { ok: false, text: result.error };
  });
}
</script>

<template>
  <AuthCard>
    <h1 class="text-3xl font-semibold">{{ t("Quên mật khẩu") }}</h1>
    <FormMessage :message="message" class="mt-8" />
    <form v-if="!message?.ok" class="mt-8 space-y-5" method="post" @submit.prevent="submit">
      <p class="text-sm text-muted">{{ t("Nhập email của bạn, chúng tôi sẽ gửi liên kết đặt lại mật khẩu.") }}</p>
      <TextField :label="t('Email')" name="email" type="email" required autocomplete="email" />
      <SubmitButton :pending="pending" class="w-full">{{ t("Gửi liên kết") }}</SubmitButton>
    </form>
    <p class="mt-8 text-center text-sm">
      <NuxtLink to="/login" class="text-brand hover:underline">{{ t("Quay lại đăng nhập") }}</NuxtLink>
    </p>
  </AuthCard>
</template>
