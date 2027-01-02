<script setup lang="ts">
import { CircleCheck, CircleX, Clock, LoaderCircle } from "@lucide/vue";
import type { ActionResult, OrderPayment } from "#shared/types/store";
import { queryText } from "#shared/utils/listing";

/** Return URL of redirect gateways (MoMo, Ngân Lượng): hands the gateway's query values to the API. Safe to repeat. */
const { t } = useI18n();
const { call } = useApi();
const route = useRoute();
usePageSeo({ title: t("Payment result"), index: false });

const result = ref<ActionResult<OrderPayment> | null>(null);
onMounted(async () => {
  const data = Object.fromEntries(Object.keys(route.query).map((key) => [key, queryText(route.query, key)]));
  result.value = await call<OrderPayment>(`/api/shop/payments/${encodeURIComponent(String(route.params.method))}/confirm`, { body: { data } });
  void useCartCount().load();
});

const payment = computed(() => (result.value?.ok ? result.value.data.payment : null));
const paid = computed(() => payment.value?.status === "paid" || payment.value?.status === "placed");
const waiting = computed(() => payment.value?.status === "pending");
</script>

<template>
  <div class="container-page flex max-w-xl flex-col items-center py-20 text-center">
    <template v-if="!result">
      <LoaderCircle class="size-12 animate-spin text-brand" />
      <p class="mt-6 text-muted">{{ t("Confirming your payment…") }}</p>
    </template>
    <template v-else-if="!result.ok">
      <CircleX class="size-16 text-danger" :stroke-width="1.5" />
      <h1 class="mt-6 text-3xl font-semibold">{{ t("Could not confirm the payment") }}</h1>
      <p class="mt-4 text-muted">{{ result.error }}</p>
      <NuxtLink to="/account/orders" class="btn-outline mt-8">{{ t("My orders") }}</NuxtLink>
    </template>
    <template v-else>
      <component :is="paid ? CircleCheck : waiting ? Clock : CircleX" class="size-16" :class="paid ? 'text-brand' : waiting ? 'text-amber-500' : 'text-danger'" :stroke-width="1.5" />
      <h1 class="mt-6 text-3xl font-semibold">
        {{ paid ? t("Payment successful") : waiting ? t("Waiting for the payment gateway to confirm") : t("The payment did not go through.") }}
      </h1>
      <p v-if="payment?.message" class="mt-4 text-muted">{{ payment.message }}</p>
      <NuxtLink :to="`/account/orders/${result.data.orderId}`" class="btn-primary mt-8">{{ t("View order") }}</NuxtLink>
    </template>
  </div>
</template>
