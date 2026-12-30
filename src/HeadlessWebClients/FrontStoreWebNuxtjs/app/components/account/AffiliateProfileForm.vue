<script setup lang="ts">
import type { AffiliateAccount } from "#shared/types/store";

/** Phone, link name, channels and bank account of the affiliate. */
defineProps<{ affiliate: NonNullable<AffiliateAccount["affiliate"]> }>();
const emit = defineEmits<{ done: [] }>();
const { t } = useI18n();
const { call } = useApi();
const { pending, run } = useTask();
const message = ref<FormMessage>(null);

function submit(e: Event) {
  const body = formValues(e.currentTarget);
  void run(async () => {
    const result = await call("/api/shop/me/affiliate", { method: "PUT", body });
    message.value = result.ok ? { ok: true, text: t("Đã lưu thông tin cộng tác viên.") } : { ok: false, text: result.error };
    if (result.ok) emit("done");
  });
}
</script>

<template>
  <details class="card">
    <summary class="cursor-pointer px-6 py-4 font-medium">{{ t("Thông tin cộng tác viên và tài khoản ngân hàng") }}</summary>
    <form class="space-y-5 border-t border-line p-6" method="post" @submit.prevent="submit">
      <FormMessage :message="message" />
      <div class="grid gap-4 sm:grid-cols-2">
        <TextField :label="t('Số điện thoại')" name="phone" type="tel" required maxlength="450" :value="affiliate.phone" />
        <TextField :label="t('Tên trong link (không bắt buộc)')" name="friendlyUrlName" maxlength="200" :value="affiliate.friendlyUrlName">
          <p class="mt-1 text-sm text-muted">{{ t("Đổi tên sẽ làm hỏng các link đã chia sẻ với tên cũ.") }}</p>
        </TextField>
        <div class="sm:col-span-2">
          <label class="label" for="pf-channels">{{ t("Bạn sẽ giới thiệu cửa hàng ở đâu?") }}</label>
          <textarea id="pf-channels" name="channels" class="input" rows="2" maxlength="2000" :value="affiliate.channels ?? ''" />
        </div>
      </div>
      <PayoutFields :values="affiliate" />
      <SubmitButton :pending="pending">{{ t("Lưu thay đổi") }}</SubmitButton>
    </form>
  </details>
</template>
