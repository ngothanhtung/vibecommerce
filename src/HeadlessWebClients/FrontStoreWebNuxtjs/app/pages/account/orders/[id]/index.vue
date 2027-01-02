<script setup lang="ts">
import { ArrowLeft, Gift, Ticket, Undo2 } from "@lucide/vue";
import type { MapSettings, OrderDetail, ShipmentTracking } from "#shared/types/store";
import { addressLine, formatDate } from "#shared/utils/format";

const REFRESH_MS = 30_000;

const { t, culture, number } = useI18n();
const { find } = useApi();
const { timeZone } = useLayoutData().value.store;
const id = String(useRoute().params.id);
usePageSeo({ title: t("Order #{0}", id), index: false });

const { data, refresh } = await usePageData(`order:${id}`, async () => {
  const order = /^\d+$/.test(id) ? await find<OrderDetail>(`/api/shop/orders/${id}`) : null;
  const shipments = order ? ((await find<ShipmentTracking[]>(`/api/shop/orders/${id}/shipments`)) ?? []) : [];
  const map = shipments.length > 0 ? await find<MapSettings>("/api/store/shipping/map").catch(() => null) : null;
  return { order, shipments, map };
});

const order = computed(() => data.value?.order);
const isLive = computed(() => data.value?.shipments.some((s) => s.isLive));
// The driver's position, while one is on the way.
let timer: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  timer = setInterval(() => {
    if (isLive.value && !document.hidden) void refresh();
  }, REFRESH_MS);
});
onBeforeUnmount(() => clearInterval(timer));

type Row = { label: string; value: string };
const rows = computed<Row[]>(() => {
  if (!order.value) return [];
  const { totals, rewardPoints, giftCards } = order.value;
  const all: (Row | false)[] = [
    { label: t("Subtotal"), value: totals.subTotalText },
    totals.discountAmount > 0 && { label: t("Discount"), value: `−${totals.discountAmountText}` },
    { label: t("Shipping fee"), value: totals.shippingFeeAmountText },
    totals.taxAmount > 0 && { label: t("Tax"), value: totals.taxAmountText },
    totals.paymentFeeAmount > 0 && { label: t("Payment fee"), value: totals.paymentFeeAmountText },
    rewardPoints.redeemedPoints > 0 && { label: t("Reward points ({0} points)", number(rewardPoints.redeemedPoints)), value: `−${totals.redeemedRewardPointsAmountText}` },
    totals.giftCardAmount > 0 && { label: t("Gift cards ({0})", giftCards.map((g) => g.code).join(", ")), value: `−${totals.giftCardAmountText}` },
  ];
  return all.filter((row) => row !== false);
});
</script>

<template>
  <NotFound v-if="!order || !data" />
  <section v-else class="space-y-6">
    <NuxtLink to="/account/orders" class="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"><ArrowLeft class="size-4" /> {{ t("My orders") }}</NuxtLink>
    <div class="flex flex-wrap items-center gap-3">
      <h2 class="text-3xl font-semibold">{{ t("Order #{0}", order.id) }}</h2>
      <StatusBadge :status="order.status" :known="ORDER_STATUS" />
    </div>
    <p class="text-sm text-muted">{{ formatDate(order.createdOn, culture, timeZone, true) }}</p>
    <div v-if="order.canRequestReturn" class="flex flex-wrap items-center gap-3">
      <NuxtLink :to="`/account/orders/${order.id}/return`" class="btn-outline"><Undo2 class="size-4" /> {{ t("Return items") }}</NuxtLink>
      <span class="text-sm text-muted">{{ t("Something wrong with your order? Ask to return or exchange it.") }}</span>
    </div>

    <ShipmentTracking :shipments="data.shipments" :map="data.map" />

    <div class="card">
      <ul class="divide-y divide-line">
        <li v-for="item in order.items" :key="item.productId" class="flex gap-4 p-5">
          <ThumbnailImage :src="item.imageUrl" sizes="64px" class="size-16 rounded-lg" />
          <div class="flex-1 text-sm">
            <p class="font-medium">{{ item.productName }}</p>
            <p v-if="item.options.length > 0" class="text-muted">{{ item.options.map((o) => `${o.name}: ${o.value}`).join(" · ") }}</p>
            <p v-if="item.giftCardRecipient" class="text-muted">{{ t("Gift card for {0}", item.giftCardRecipient) }}</p>
            <p class="mt-1 text-muted">{{ item.productPriceText }} × {{ item.quantity }}</p>
          </div>
          <p class="text-sm font-medium">{{ item.lineTotalText }}</p>
        </li>
      </ul>
      <dl class="space-y-2 border-t border-line p-5 text-sm">
        <div v-for="row in rows" :key="row.label" class="flex justify-between">
          <dt class="text-muted">{{ row.label }}</dt>
          <dd>{{ row.value }}</dd>
        </div>
        <div class="flex justify-between border-t border-line pt-3 text-base font-semibold">
          <dt>{{ t("Total") }}</dt>
          <dd>{{ order.totals.orderTotalText }}</dd>
        </div>
      </dl>
      <p v-if="order.viewedCurrency" class="border-t border-line px-5 py-3 text-sm text-muted">
        {{ t("You ordered with prices in {0}: about {1}.", order.viewedCurrency.code, order.viewedCurrency.orderTotalText) }}
      </p>
      <p v-if="order.giftCards.some((g) => g.returned)" class="flex items-center gap-1.5 border-t border-line px-5 py-3 text-sm text-muted">
        <Ticket class="size-4" /> {{ t("The amount paid with gift cards was given back to the cards.") }}
      </p>
      <p v-if="order.rewardPoints.earnedPoints > 0" class="flex items-center gap-1.5 border-t border-line px-5 py-3 text-sm text-muted">
        <Gift class="size-4" />
        {{
          order.rewardPoints.earnedReversed
            ? t("The {0} reward points of this order were taken back.", number(order.rewardPoints.earnedPoints))
            : t("This order earned you {0} reward points.", number(order.rewardPoints.earnedPoints))
        }}
      </p>
    </div>

    <div class="grid gap-6 sm:grid-cols-2">
      <div v-if="order.shippingAddress" class="card p-5 text-sm">
        <p class="font-semibold">{{ t("Shipping address") }}</p>
        <p class="mt-2">{{ order.shippingAddress.contactName }} · {{ order.shippingAddress.phone }}</p>
        <p class="mt-1 text-muted">{{ addressLine(order.shippingAddress) }}</p>
      </div>
      <div class="card space-y-1 p-5 text-sm">
        <p class="font-semibold">{{ t("Payment & shipping") }}</p>
        <p class="pt-1"><span class="text-muted">{{ t("Payment method") }}:</span> {{ order.paymentMethod ?? "—" }}</p>
        <p><span class="text-muted">{{ t("Shipping") }}:</span> {{ order.shippingMethod ?? "—" }}</p>
        <p v-if="order.couponCode"><span class="text-muted">{{ t("Coupon code") }}:</span> {{ order.couponCode }}</p>
        <p v-if="order.orderNote"><span class="text-muted">{{ t("Note") }}:</span> {{ order.orderNote }}</p>
      </div>
    </div>
  </section>
</template>
