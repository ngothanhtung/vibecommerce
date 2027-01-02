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
usePageSeo({ title: t("Reward points"), index: false });
// Not found: the store has no reward points program.
const { data: points } = await usePageData("reward-points", () => find<RewardPoints>("/api/shop/me/reward-points", { page: page.value }), { watch: [page] });

const date = (iso: string, withTime = false) => formatDate(iso, culture, timeZone, withTime);
const typeLabel: Record<RewardPointsEntry["type"], string> = {
  Registration: t("Registration bonus"),
  Purchase: t("Earned with an order"),
  Redeemed: t("Used on an order"),
  Admin: t("Adjusted by the store"),
  PurchaseReversed: t("Taken back (order canceled)"),
  RedeemedReturned: t("Given back (order canceled)"),
  Expired: t("Expired"),
};
function stateText(entry: RewardPointsEntry) {
  const left = number(entry.remainingPoints ?? 0);
  switch (entry.state) {
    case "pending":
      return t("Usable from {0}", date(entry.activatedOn));
    case "active":
      return entry.endOn ? t("{0} left, expires {1}", left, date(entry.endOn)) : t("{0} left", left);
    case "used":
      return t("Used");
    case "expired":
      return t("Expired");
    default:
      return "";
  }
}
</script>

<template>
  <NotFound v-if="!points" />
  <section v-else>
    <h2 class="mb-6 font-sans text-lg font-semibold">{{ t("Reward points") }}</h2>
    <div class="grid gap-4 sm:grid-cols-3">
      <StatCard :label="t('Points you can use')" :value="number(points.balance)" :note="t('Worth {0}', points.balanceAmountText)" />
      <StatCard :label="t('Waiting for activation')" :value="number(points.pending)" />
      <StatCard :label="t('Expiring next')" :value="number(points.expiringPoints)" :note="points.nextExpiry ? t('On {0}', date(points.nextExpiry)) : undefined" />
    </div>
    <p class="mt-4 text-sm text-muted">
      {{ t("1 point = {0}. Use your points at checkout.", points.exchangeRateText) }}
      {{ points.minimumPointsToUse > 0 ? t("You need at least {0} points to use them.", number(points.minimumPointsToUse)) : "" }}
    </p>

    <div v-if="points.total === 0" class="card mt-6 flex flex-col items-center gap-4 px-6 py-16 text-center">
      <Gift class="size-10 text-stone-300" />
      <p class="text-muted">{{ t("You have no reward points yet. Your orders earn reward points.") }}</p>
    </div>
    <div v-else class="card mt-6 overflow-x-auto">
      <table class="w-full text-sm">
        <thead class="border-b border-line text-left text-muted">
          <tr>
            <th class="px-5 py-3 font-medium">{{ t("Date") }}</th>
            <th class="px-5 py-3 font-medium">{{ t("Content") }}</th>
            <th class="px-5 py-3 text-right font-medium">{{ t("Points") }}</th>
            <th class="px-5 py-3 font-medium">{{ t("Status") }}</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-line">
          <tr v-for="entry in points.items" :key="entry.id" class="align-top">
            <td class="whitespace-nowrap px-5 py-3 text-muted">{{ date(entry.createdOn, true) }}</td>
            <td class="px-5 py-3">
              {{ typeLabel[entry.type] ?? entry.type }}
              <template v-if="entry.orderId">
                · <NuxtLink :to="`/account/orders/${entry.orderId}`" class="hover:underline">{{ t("Order #{0}", entry.orderId) }}</NuxtLink>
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
