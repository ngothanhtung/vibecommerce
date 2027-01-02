<script setup lang="ts">
import { Undo2 } from "@lucide/vue";
import type { ReturnRequest } from "#shared/types/store";
import { formatDate } from "#shared/utils/format";
import { queryText } from "#shared/utils/listing";

const { t, culture } = useI18n();
const { get } = useApi();
const { timeZone } = useLayoutData().value.store;
const sent = queryText(useRoute().query, "sent");
usePageSeo({ title: t("Return requests"), index: false });
const { data: requests } = await usePageData("returns", () => get<ReturnRequest[]>("/api/shop/return-requests"));

const details = (r: ReturnRequest) =>
  [
    { label: t("Reason for return"), text: r.reasonForReturn },
    { label: t("Requested action"), text: r.requestedAction },
    { label: t("Your comments"), text: r.customerComments },
  ].filter((d) => d.text);
</script>

<template>
  <section>
    <h2 class="mb-6 font-sans text-lg font-semibold">{{ t("Return requests") }}</h2>
    <p v-if="sent" class="alert-success mb-6" role="status">{{ t("Your return request {0} has been sent. We will email you when its status changes.", sent) }}</p>
    <div v-if="!requests?.length" class="card flex flex-col items-center gap-4 px-6 py-16 text-center">
      <Undo2 class="size-10 text-stone-300" />
      <div>
        <p class="text-muted">{{ t("You have not requested any return yet.") }}</p>
        <p class="mt-1 text-sm text-muted">{{ t("To return items, open a delivered order and choose “Return items”.") }}</p>
      </div>
      <NuxtLink to="/account/orders" class="btn-outline">{{ t("My orders") }}</NuxtLink>
    </div>
    <ul v-else class="space-y-4">
      <li v-for="r in requests" :key="r.customNumber" class="card p-5">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p class="font-medium">{{ t("Return request #{0}", r.customNumber) }}</p>
            <p class="mt-1 text-sm text-muted">
              {{ formatDate(r.createdOn, culture, timeZone) }} ·
              <NuxtLink :to="`/account/orders/${r.orderId}`" class="hover:text-ink hover:underline">{{ t("Order #{0}", r.orderId) }}</NuxtLink>
            </p>
          </div>
          <StatusBadge :status="r.status" :known="RETURN_STATUS" />
        </div>
        <div class="mt-4 flex items-center gap-4">
          <ThumbnailImage :src="r.imageUrl" sizes="56px" class="size-14 rounded-lg" />
          <div class="text-sm">
            <p class="font-medium">{{ r.productName }}</p>
            <p v-if="r.options.length > 0" class="text-muted">{{ r.options.map((o) => `${o.name}: ${o.value}`).join(" · ") }}</p>
            <p class="text-muted">{{ t("Quantity: {0}", r.quantity) }}</p>
          </div>
        </div>
        <dl v-if="details(r).length > 0" class="mt-4 grid gap-1 border-t border-line pt-4 text-sm sm:grid-cols-[11rem_minmax(0,1fr)]">
          <template v-for="d in details(r)" :key="d.label">
            <dt class="text-muted">{{ d.label }}</dt>
            <dd class="whitespace-pre-line">{{ d.text }}</dd>
          </template>
        </dl>
      </li>
    </ul>
  </section>
</template>
