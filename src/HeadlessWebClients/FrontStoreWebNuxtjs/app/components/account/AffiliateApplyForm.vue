<script setup lang="ts">
import type { AffiliateApplicationInput, Country, Profile } from "#shared/types/store";

/** Application to the affiliate program (again after a refusal). */
const props = defineProps<{ countries: Country[]; profile: Profile; terms: string | null }>();
const emit = defineEmits<{ done: [] }>();
const { t } = useI18n();
const { call } = useApi();
const { pending, run } = useTask();
const message = ref<FormMessage>(null);
const countryId = ref(props.countries.find((c) => c.id === "VN")?.id ?? props.countries[0]?.id ?? "");
const stateId = ref("");
const states = useRegions(() => (countryId.value ? `countries/${countryId.value}/states-provinces` : null));

function submit(e: Event) {
  const { acceptTerms, ...values } = formValues(e.currentTarget);
  void run(async () => {
    const body = { ...values, countryId: countryId.value, stateOrProvinceId: Number(stateId.value) || null, acceptTerms: acceptTerms === "true" } as AffiliateApplicationInput;
    const result = await call("/api/shop/me/affiliate", { body });
    if (result.ok) emit("done");
    else message.value = { ok: false, text: result.error };
  });
}
</script>

<template>
  <form class="card space-y-5 p-6" method="post" @submit.prevent="submit">
    <h3 class="font-sans text-base font-semibold">{{ t("Apply to become an affiliate") }}</h3>
    <FormMessage :message="message" />
    <div class="grid gap-4 sm:grid-cols-2">
      <TextField :label="t('Full name')" name="fullName" required maxlength="450" autocomplete="name" :value="profile.fullName" />
      <TextField :label="t('Phone number')" name="phone" type="tel" required maxlength="450" autocomplete="tel" :value="profile.phoneNumber" />
      <div>
        <label class="label" for="aff-country">{{ t("Country") }}</label>
        <select id="aff-country" v-model="countryId" class="input" @change="stateId = ''">
          <option v-for="c in countries" :key="c.id" :value="c.id">{{ c.name }}</option>
        </select>
      </div>
      <div>
        <label class="label" for="aff-state">{{ t("Province / state") }}</label>
        <select id="aff-state" v-model="stateId" class="input" required>
          <option value="">{{ t("Choose a state / province") }}</option>
          <option v-for="s in states" :key="s.id" :value="String(s.id)">{{ s.name }}</option>
        </select>
      </div>
      <div class="sm:col-span-2">
        <label class="label" for="aff-channels">{{ t("Where will you share our store?") }}</label>
        <textarea id="aff-channels" name="channels" class="input" rows="3" maxlength="2000" :placeholder="t('For example: Facebook page, TikTok channel, blog address…')" />
      </div>
      <TextField :label="t('Name in your links (optional)')" name="friendlyUrlName" maxlength="200" placeholder="blog-me-bim" class="sm:col-span-2">
        <p class="mt-1 text-sm text-muted">{{ t("Lower-case letters, digits and dashes. Without one, your links use your affiliate number.") }}</p>
      </TextField>
    </div>
    <div>
      <p class="label">{{ t("Where we pay your commissions") }}</p>
      <PayoutFields />
      <p class="mt-1 text-sm text-muted">{{ t("You can add these later, they are needed before your first payout.") }}</p>
    </div>
    <div v-if="terms">
      <p class="label">{{ t("Program terms") }}</p>
      <RichText :html="terms" class="max-h-60 overflow-y-auto rounded-lg border border-line p-4 text-sm" />
      <label class="mt-3 flex items-center gap-2 text-sm">
        <input type="checkbox" name="acceptTerms" value="true" required class="size-4 accent-brand" />
        {{ t("I accept the affiliate program terms") }}
      </label>
    </div>
    <SubmitButton :pending="pending">{{ t("Send my application") }}</SubmitButton>
  </form>
</template>
