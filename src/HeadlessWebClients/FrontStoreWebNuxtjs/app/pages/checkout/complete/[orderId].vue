<script setup lang="ts">
import { CircleCheck } from "@lucide/vue";

const { t } = useI18n();
const orderId = String(useRoute().params.orderId);
usePageSeo({ title: t("Đặt hàng thành công"), index: false });
// The order took what was in the cart.
onMounted(useCartCount().load);
</script>

<template>
  <div>
    <div class="container-page flex max-w-xl flex-col items-center py-20 text-center">
      <CircleCheck class="size-16 text-brand" :stroke-width="1.5" />
      <h1 class="mt-6 text-4xl font-semibold">{{ t("Cảm ơn bạn đã đặt hàng!") }}</h1>
      <p class="mt-4 text-muted">{{ t("Đơn hàng #{0} đã được ghi nhận. Chúng tôi sẽ sớm liên hệ để giao hàng.", orderId) }}</p>
      <div class="mt-8 flex flex-wrap justify-center gap-3">
        <NuxtLink :to="`/account/orders/${orderId}`" class="btn-primary">{{ t("Xem đơn hàng") }}</NuxtLink>
        <NuxtLink :to="{ path: '/' }" class="btn-outline">{{ t("Tiếp tục mua sắm") }}</NuxtLink>
      </div>
    </div>
    <div class="container-page pb-16"><WidgetSlot :zone="ZONE.checkoutSuccess" inset /></div>
  </div>
</template>
