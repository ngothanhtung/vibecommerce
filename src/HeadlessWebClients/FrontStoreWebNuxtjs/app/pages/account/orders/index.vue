<script setup lang="ts">
import { ChevronRight, Package } from "@lucide/vue";
import type { OrderSummary, Paged } from "#shared/types/store";
import { formatDate } from "#shared/utils/format";
import { queryPage } from "#shared/utils/listing";

const { t, culture } = useI18n();
const { get } = useApi();
const { timeZone } = useLayoutData().value.store;
const route = useRoute();
const page = computed(() => queryPage(route.query));
usePageSeo({ title: t("Đơn hàng của tôi"), index: false });
const { data: orders } = await usePageData("orders", () => get<Paged<OrderSummary>>("/api/shop/orders", { page: page.value, pageSize: 10 }), { watch: [page] });
</script>

<template>
  <section v-if="orders">
    <h2 class="mb-6 font-sans text-lg font-semibold">{{ t("Đơn hàng của tôi") }}</h2>
    <div v-if="orders.items.length === 0" class="card flex flex-col items-center gap-4 px-6 py-16 text-center">
      <Package class="size-10 text-stone-300" />
      <p class="text-muted">{{ t("Bạn chưa có đơn hàng nào.") }}</p>
      <NuxtLink to="/search" class="btn-primary">{{ t("Mua sắm ngay") }}</NuxtLink>
    </div>
    <ul v-else class="card divide-y divide-line">
      <li v-for="o in orders.items" :key="o.id">
        <NuxtLink :to="`/account/orders/${o.id}`" class="flex items-center gap-4 p-5 hover:bg-stone-50">
          <div class="flex-1">
            <p class="font-medium">{{ t("Đơn hàng #{0}", o.id) }} <StatusBadge :status="o.status" :known="ORDER_STATUS" class="ml-2 align-middle" /></p>
            <p class="mt-1 text-sm text-muted">{{ formatDate(o.createdOn, culture, timeZone, true) }} · {{ t("{0} sản phẩm", o.itemCount) }}</p>
          </div>
          <p class="font-semibold">{{ o.orderTotalText }}</p>
          <ChevronRight class="size-4 text-muted" />
        </NuxtLink>
      </li>
    </ul>
    <PageNumbers :page="orders.page" :page-size="orders.pageSize" :total="orders.total" />
  </section>
</template>
