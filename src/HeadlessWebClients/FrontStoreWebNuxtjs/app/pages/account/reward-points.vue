<script setup lang="ts">
import { Gift } from "@lucide/vue";
import type { RewardPoints, RewardPointsEntry } from "#shared/types/store";
import { formatDate } from "#shared/utils/format";
import { queryPage } from "#shared/utils/listing";

const { t, culture, number } = useI18n();
const { find } = useApi();
const { timeZone } = useLayoutData().value.store;
const route = useRoute();
const page = computed(() => queryPage(route.query));
usePageSeo({ title: t("Điểm thưởng"), index: false });
// Not found: the store has no reward points program.
const { data: points } = await usePageData("reward-points", () => find<RewardPoints>("/api/shop/me/reward-points", { page: page.value }), { watch: [page] });

const date = (iso: string, withTime = false) => formatDate(iso, culture, timeZone, withTime);
const typeLabel: Record<RewardPointsEntry["type"], string> = {
  Registration: t("Thưởng đăng ký tài khoản"),
  Purchase: t("Tích điểm từ đơn hàng"),
  Redeemed: t("Dùng cho đơn hàng"),
  Admin: t("Cửa hàng điều chỉnh"),
  PurchaseReversed: t("Thu hồi (đơn hàng bị huỷ)"),
  RedeemedReturned: t("Hoàn lại (đơn hàng bị huỷ)"),
  Expired: t("Hết hạn"),
};
function stateText(entry: RewardPointsEntry) {
  const left = number(entry.remainingPoints ?? 0);
  switch (entry.state) {
    case "pending":
      return t("Dùng được từ {0}", date(entry.activatedOn));
    case "active":
      return entry.endOn ? t("Còn {0}, hết hạn {1}", left, date(entry.endOn)) : t("Còn {0}", left);
    case "used":
      return t("Đã dùng hết");
    case "expired":
      return t("Hết hạn");
    default:
      return "";
  }
}
</script>

<template>
  <NotFound v-if="!points" />
  <section v-else>
    <h2 class="mb-6 font-sans text-lg font-semibold">{{ t("Điểm thưởng") }}</h2>
    <div class="grid gap-4 sm:grid-cols-3">
      <StatCard :label="t('Điểm có thể dùng')" :value="number(points.balance)" :note="t('Trị giá {0}', points.balanceAmountText)" />
      <StatCard :label="t('Đang chờ kích hoạt')" :value="number(points.pending)" />
      <StatCard :label="t('Sắp hết hạn')" :value="number(points.expiringPoints)" :note="points.nextExpiry ? t('Vào ngày {0}', date(points.nextExpiry)) : undefined" />
    </div>
    <p class="mt-4 text-sm text-muted">
      {{ t("1 điểm = {0}. Dùng điểm ở bước thanh toán khi đặt hàng.", points.exchangeRateText) }}
      {{ points.minimumPointsToUse > 0 ? t("Cần tối thiểu {0} điểm mới dùng được.", number(points.minimumPointsToUse)) : "" }}
    </p>

    <div v-if="points.total === 0" class="card mt-6 flex flex-col items-center gap-4 px-6 py-16 text-center">
      <Gift class="size-10 text-stone-300" />
      <p class="text-muted">{{ t("Bạn chưa có điểm thưởng. Đơn hàng của bạn sẽ được tích điểm thưởng.") }}</p>
    </div>
    <div v-else class="card mt-6 overflow-x-auto">
      <table class="w-full text-sm">
        <thead class="border-b border-line text-left text-muted">
          <tr>
            <th class="px-5 py-3 font-medium">{{ t("Thời gian") }}</th>
            <th class="px-5 py-3 font-medium">{{ t("Nội dung") }}</th>
            <th class="px-5 py-3 text-right font-medium">{{ t("Điểm") }}</th>
            <th class="px-5 py-3 font-medium">{{ t("Trạng thái") }}</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-line">
          <tr v-for="entry in points.items" :key="entry.id" class="align-top">
            <td class="whitespace-nowrap px-5 py-3 text-muted">{{ date(entry.createdOn, true) }}</td>
            <td class="px-5 py-3">
              {{ typeLabel[entry.type] ?? entry.type }}
              <template v-if="entry.orderId">
                · <NuxtLink :to="`/account/orders/${entry.orderId}`" class="hover:underline">{{ t("Đơn hàng #{0}", entry.orderId) }}</NuxtLink>
              </template>
              <span v-if="entry.message" class="mt-0.5 block text-muted">{{ entry.message }}</span>
            </td>
            <td class="whitespace-nowrap px-5 py-3 text-right font-medium" :class="entry.points < 0 ? 'text-danger' : 'text-emerald-700'">
              {{ entry.points > 0 ? "+" : "−" }}{{ number(Math.abs(entry.points)) }}
            </td>
            <td class="px-5 py-3 text-muted">{{ stateText(entry) }}</td>
          </tr>
        </tbody>
      </table>
      <TablePages :page="points.page" :page-size="points.pageSize" :total="points.total" />
    </div>
  </section>
</template>
