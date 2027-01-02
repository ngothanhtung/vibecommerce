<script setup lang="ts">
import { Bike, ExternalLink, Phone } from "@lucide/vue";
import type { MapSettings, ShipmentTracking } from "#shared/types/store";
import { formatDate } from "#shared/utils/format";

/** The order's deliveries: status, driver, map and journey (newest first). */
const props = defineProps<{ shipments: ShipmentTracking[]; map: MapSettings | null }>();
const { t, culture } = useI18n();
const { timeZone } = useLayoutData().value.store;
const date = (iso: string, withTime = false) => formatDate(iso, culture, timeZone, withTime);

const rows = computed(() =>
  props.shipments.map((s) => {
    const courierPoint = s.isFinal ? null : (s.courier?.location ?? null);
    return { ...s, courierPoint, hasMap: Boolean(props.map && (s.origin || s.destination || courierPoint)) };
  }),
);
</script>

<template>
  <div v-if="rows.length > 0" class="space-y-4">
    <h3 class="text-xl font-semibold">{{ t("Delivery") }}</h3>
    <div v-for="s in rows" :key="s.id" class="card space-y-4 p-5 text-sm">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p class="font-semibold">{{ s.serviceName ?? t(s.carrierName) }}</p>
          <p v-if="s.trackingNumber" class="text-muted">
            {{ t("Tracking number") }}:
            <a v-if="s.trackingUrl" :href="s.trackingUrl" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 text-ink underline">
              {{ s.trackingNumber }} <ExternalLink class="size-3.5" />
            </a>
            <template v-else>{{ s.trackingNumber }}</template>
          </p>
          <p v-if="s.deliveredOn" class="text-muted">{{ t("Delivered on {0}", date(s.deliveredOn, true)) }}</p>
          <p v-else-if="s.expectedDeliveryOn && !s.isFinal" class="text-muted">{{ t("Expected delivery: {0}", date(s.expectedDeliveryOn)) }}</p>
        </div>
        <StatusBadge :status="s.status" :known="SHIPMENT_STATUS" :name="s.statusKey" />
      </div>
      <p v-if="s.statusReason && s.status >= 60">{{ s.statusReason }}</p>
      <div v-if="s.courier && !s.isFinal && (s.courier.name || s.courier.phone)" class="flex items-center gap-3">
        <img v-if="s.courier.photoUrl" :src="s.courier.photoUrl" alt="" class="size-10 rounded-full object-cover" />
        <Bike v-else class="size-6 text-muted" />
        <div>
          <p class="font-medium">
            {{ s.courier.name }} <span v-if="s.courier.vehicle" class="font-normal text-muted">· {{ s.courier.vehicle }}</span>
          </p>
          <a v-if="s.courier.phone" :href="`tel:${s.courier.phone}`" class="inline-flex items-center gap-1 underline"><Phone class="size-3.5" /> {{ s.courier.phone }}</a>
        </div>
      </div>
      <div v-if="map && s.hasMap" class="space-y-1">
        <LazyShipmentMap :settings="map" :origin="s.origin" :destination="s.destination" :courier="s.courierPoint" :route="s.route" />
        <p v-if="s.isLive && s.courierPoint" class="text-xs text-muted">{{ t("The driver's position refreshes automatically.") }}</p>
      </div>
      <ol v-if="s.events.length > 0" class="space-y-3 border-l-2 border-line pl-4">
        <li v-for="(e, i) in s.events" :key="`${e.occurredOn}-${i}`" class="relative">
          <span class="absolute -left-[1.4rem] top-1.5 size-2.5 rounded-full" :class="i === 0 ? 'bg-emerald-500' : 'bg-stone-300'" />
          <p>
            <span class="font-medium">{{ SHIPMENT_STATUS[e.status] ? t(SHIPMENT_STATUS[e.status]!.label) : e.statusKey }}</span>
            {{ " " }}<span class="text-muted">· {{ date(e.occurredOn, true) }}</span>
          </p>
          <p v-if="e.description">{{ e.description }}</p>
          <p v-if="e.location" class="text-xs text-muted">{{ e.location }}</p>
        </li>
      </ol>
      <p v-if="rows.length > 1 && s.items.length > 0" class="text-muted">
        {{ t("In this parcel") }}: {{ s.items.map((x) => `${x.productName} × ${x.quantity}`).join(", ") }}
      </p>
    </div>
  </div>
</template>
