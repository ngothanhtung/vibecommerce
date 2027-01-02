<script setup lang="ts">
import { CircleCheck } from "@lucide/vue";

const { t } = useI18n();
const orderId = String(useRoute().params.orderId);
usePageSeo({ title: t("Order placed"), index: false });
// The order took what was in the cart.
onMounted(useCartCount().load);
</script>

<template>
  <div>
    <div class="container-page flex max-w-xl flex-col items-center py-20 text-center">
      <CircleCheck class="size-16 text-brand" :stroke-width="1.5" />
      <h1 class="mt-6 text-4xl font-semibold">{{ t("Thank you for your order!") }}</h1>
      <p class="mt-4 text-muted">{{ t("Order #{0} has been received. We will contact you soon about delivery.", orderId) }}</p>
      <div class="mt-8 flex flex-wrap justify-center gap-3">
        <NuxtLink :to="`/account/orders/${orderId}`" class="btn-primary">{{ t("View order") }}</NuxtLink>
        <NuxtLink :to="{ path: '/' }" class="btn-outline">{{ t("Continue shopping") }}</NuxtLink>
      </div>
    </div>
    <div class="container-page pb-16"><WidgetSlot :zone="ZONE.checkoutSuccess" inset /></div>
  </div>
</template>
