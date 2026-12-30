<script setup lang="ts">
const { t } = useI18n();
const { call } = useApi();
const { pending, run } = useTask();
const message = ref<FormMessage>(null);
usePageSeo({ title: t("Đăng ký"), index: false });
const { returnUrl, finish } = await useSignIn();

function submit(e: Event) {
  const { email, password, confirmPassword, fullName, phoneNumber } = formValues(e.currentTarget);
  if (password !== confirmPassword) {
    message.value = { ok: false, text: t("Mật khẩu nhập lại không khớp.") };
    return;
  }
  void run(async () => {
    const result = await call("/api/auth/register", { body: { email, password, fullName, phoneNumber: phoneNumber || undefined } });
    if (result.ok) finish();
    else message.value = { ok: false, text: result.error };
  });
}
</script>

<template>
  <AuthCard>
    <h1 class="text-3xl font-semibold">{{ t("Tạo tài khoản") }}</h1>
    <form class="mt-8 space-y-5" method="post" @submit.prevent="submit">
      <FormMessage :message="message" />
      <TextField :label="t('Họ tên')" name="fullName" required autocomplete="name" />
      <TextField :label="t('Email')" name="email" type="email" required autocomplete="email" />
      <TextField :label="t('Số điện thoại')" name="phoneNumber" type="tel" autocomplete="tel" />
      <TextField :label="t('Mật khẩu')" name="password" type="password" required minlength="6" autocomplete="new-password" />
      <TextField :label="t('Nhập lại mật khẩu')" name="confirmPassword" type="password" required minlength="6" autocomplete="new-password" />
      <SubmitButton :pending="pending" class="w-full">{{ t("Đăng ký") }}</SubmitButton>
    </form>
    <p class="mt-8 text-center text-sm text-muted">
      {{ t("Đã có tài khoản?") }}
      <NuxtLink :to="{ path: '/login', query: { returnUrl } }" class="font-medium text-brand hover:underline">{{ t("Đăng nhập") }}</NuxtLink>
    </p>
  </AuthCard>
</template>
