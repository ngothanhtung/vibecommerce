<script setup lang="ts">
import { ArrowLeft } from "@lucide/vue";
import type { Problem, ReturnForm, ReturnRequest } from "#shared/types/store";
import { formatDate } from "#shared/utils/format";
import { CULTURE_HEADER } from "#shared/utils/i18n";

/** The return form of a shipped/completed order; the API says why when the order cannot be returned (422). */
const { t, culture } = useI18n();
const { find, call } = useApi();
const { pending, run } = useTask();
const { timeZone } = useLayoutData().value.store;
const id = String(useRoute().params.id);
usePageSeo({ title: t("Return items"), index: false });

const fetcher = useRequestFetch();
const { data } = await usePageData(`return:${id}`, async (): Promise<{ form: ReturnForm | null; refusal: string | null }> => {
  if (!/^\d+$/.test(id)) return { form: null, refusal: null };
  const path = `/api/shop/orders/${id}/return`;
  // Asked directly for the 422; anything else is handled like on the other pages.
  const refusal = await fetcher(path, { headers: { [CULTURE_HEADER]: culture }, retry: false }).then(
    () => null,
    (e: { statusCode?: number; data?: Problem }) => (e.statusCode === 422 ? (e.data?.title ?? "") : null),
  );
  return refusal !== null ? { form: null, refusal } : { form: await find<ReturnForm>(path), refusal: null };
});

const form = computed(() => data.value?.form);
const returnable = computed(() => form.value?.items.some((i) => i.availableQuantity > 0));
const quantities = ref<Record<number, number>>({});
const error = ref<string | null>(null);

function submit(e: Event) {
  const values = formValues(e.currentTarget);
  const items = Object.entries(quantities.value)
    .filter(([, quantity]) => quantity > 0)
    .map(([orderItemId, quantity]) => ({ orderItemId: Number(orderItemId), quantity }));
  if (items.length === 0) {
    error.value = t("Choose the quantity of at least one product to return.");
    return;
  }
  void run(async () => {
    const body = { items, reasonId: Number(values.reasonId) || null, actionId: Number(values.actionId) || null, comments: values.comments ?? "" };
    const result = await call<ReturnRequest[]>(`/api/shop/orders/${id}/return-requests`, { body });
    if (result.ok) await navigateTo({ path: "/account/returns", query: { sent: result.data.map((r) => `#${r.customNumber}`).join(", ") } });
    else error.value = result.error;
  });
}
</script>

<template>
  <NotFound v-if="!form && !data?.refusal" />
  <section v-else class="space-y-6">
    <NuxtLink :to="`/account/orders/${id}`" class="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"><ArrowLeft class="size-4" /> {{ t("Order #{0}", id) }}</NuxtLink>
    <div>
      <h2 class="text-3xl font-semibold">{{ t("Return items") }}</h2>
      <p v-if="form" class="mt-2 text-sm text-muted">
        {{ t("Choose the products and quantities you want to return from order #{0} ({1}).", form.orderId, formatDate(form.orderedOn, culture, timeZone)) }}
      </p>
    </div>
    <p v-if="data?.refusal" class="alert-error">{{ data.refusal }}</p>
    <form v-if="form" class="space-y-6" method="post" @submit.prevent="submit">
      <p v-if="error" class="alert-error" role="alert">{{ error }}</p>
      <div class="card">
        <ul class="divide-y divide-line">
          <li v-for="item in form.items" :key="item.orderItemId" class="flex flex-wrap items-center gap-4 p-5">
            <ThumbnailImage :src="item.imageUrl" sizes="64px" class="size-16 rounded-lg" />
            <div class="min-w-0 flex-1 text-sm">
              <p class="font-medium">{{ item.productName }}</p>
              <p v-if="item.options.length > 0" class="text-muted">{{ item.options.map((o) => `${o.name}: ${o.value}`).join(" · ") }}</p>
              <p class="mt-1 text-muted">{{ item.productPriceText }} · {{ t("Bought: {0}", item.orderedQuantity) }}</p>
            </div>
            <label v-if="item.availableQuantity > 0" class="flex items-center gap-2 text-sm">
              <span class="text-muted">{{ t("Quantity to return") }}</span>
              <select v-model.number="quantities[item.orderItemId]" class="input w-20">
                <option :value="undefined">0</option>
                <option v-for="n in item.availableQuantity" :key="n" :value="n">{{ n }}</option>
              </select>
            </label>
            <span v-else class="text-sm text-muted">{{ t("Already requested") }}</span>
          </li>
        </ul>
      </div>

      <div v-if="returnable" class="max-w-lg space-y-5">
        <div v-if="form.reasons.length > 0">
          <label class="label" for="reasonId">{{ t("Reason for return") }}</label>
          <select id="reasonId" name="reasonId" class="input" required>
            <option value="">{{ t("Choose a reason") }}</option>
            <option v-for="r in form.reasons" :key="r.id" :value="r.id">{{ r.name }}</option>
          </select>
        </div>
        <div v-if="form.actions.length > 0">
          <label class="label" for="actionId">{{ t("Requested action") }}</label>
          <select id="actionId" name="actionId" class="input" required>
            <option value="">{{ t("Choose what you would like us to do") }}</option>
            <option v-for="a in form.actions" :key="a.id" :value="a.id">{{ a.name }}</option>
          </select>
        </div>
        <div>
          <label class="label" for="comments">{{ t("Your comments") }}</label>
          <textarea id="comments" name="comments" rows="4" maxlength="2000" class="input" :placeholder="t('Describe the problem (optional)')" />
        </div>
        <SubmitButton :pending="pending">{{ t("Submit return request") }}</SubmitButton>
      </div>
      <p v-else class="text-sm text-muted">
        {{ t("Every product of this order already has a return request.") }}
        <NuxtLink to="/account/returns" class="text-brand hover:underline">{{ t("Return requests") }}</NuxtLink>
      </p>
    </form>
  </section>
</template>
