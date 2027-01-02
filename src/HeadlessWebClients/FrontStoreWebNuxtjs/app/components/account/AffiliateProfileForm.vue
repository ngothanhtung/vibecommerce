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
    message.value = result.ok ? { ok: true, text: t("Your affiliate details were saved.") } : { ok: false, text: result.error };
    if (result.ok) emit("done");
  });
}
</script>

<template>
  <details class="card">
    <summary class="cursor-pointer px-6 py-4 font-medium">{{ t("Affiliate details and bank account") }}</summary>
    <form class="space-y-5 border-t border-line p-6" method="post" @submit.prevent="submit">
      <FormMessage :message="message" />
      <div class="grid gap-4 sm:grid-cols-2">
        <TextField :label="t('Phone number')" name="phone" type="tel" required maxlength="450" :value="affiliate.phone" />
        <TextField :label="t('Name in your links (optional)')" name="friendlyUrlName" maxlength="200" :value="affiliate.friendlyUrlName">
          <p class="mt-1 text-sm text-muted">{{ t("Changing it breaks the links you already shared with the old name.") }}</p>
        </TextField>
        <div class="sm:col-span-2">
          <label class="label" for="pf-channels">{{ t("Where will you share our store?") }}</label>
          <textarea id="pf-channels" name="channels" class="input" rows="2" maxlength="2000" :value="affiliate.channels ?? ''" />
        </div>
      </div>
      <PayoutFields :values="affiliate" />
      <SubmitButton :pending="pending">{{ t("Save changes") }}</SubmitButton>
    </form>
  </details>
</template>
