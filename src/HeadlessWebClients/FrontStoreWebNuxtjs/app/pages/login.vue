<script setup lang="ts">
const { t } = useI18n();
const { call } = useApi();
const { pending, run } = useTask();
const message = ref<FormMessage>(null);
usePageSeo({ title: t("Đăng nhập"), index: false });
const { returnUrl, finish } = await useSignIn();

function submit(e: Event) {
  const { email, password } = formValues(e.currentTarget);
  void run(async () => {
    const result = await call("/api/auth/login", { body: { email, password } });
    if (result.ok) finish();
    else message.value = { ok: false, text: result.error };
  });
}
</script>

<template>
  <AuthCard>
    <h1 class="text-3xl font-semibold">{{ t("Đăng nhập") }}</h1>
    <p class="mt-2 text-sm text-muted">{{ t("Giỏ hàng hiện tại sẽ được chuyển vào tài khoản của bạn.") }}</p>
    <form class="mt-8 space-y-5" method="post" @submit.prevent="submit">
      <FormMessage :message="message" />
      <TextField :label="t('Email')" name="email" type="email" required autocomplete="email" />
      <TextField :label="t('Mật khẩu')" name="password" type="password" required autocomplete="current-password" />
      <div class="text-right">
        <NuxtLink to="/forgot-password" class="text-sm text-brand hover:underline">{{ t("Quên mật khẩu?") }}</NuxtLink>
      </div>
      <SubmitButton :pending="pending" class="w-full">{{ t("Đăng nhập") }}</SubmitButton>
    </form>
    <p class="mt-8 text-center text-sm text-muted">
      {{ t("Chưa có tài khoản?") }}
      <NuxtLink :to="{ path: '/register', query: { returnUrl } }" class="font-medium text-brand hover:underline">{{ t("Đăng ký") }}</NuxtLink>
    </p>
  </AuthCard>
</template>
