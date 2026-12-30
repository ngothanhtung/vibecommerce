<script setup lang="ts">
import "leaflet/dist/leaflet.css";
import type { MapPoint, MapSettings } from "#shared/types/store";

/** A shipment on an OpenStreetMap (Leaflet) map: the shop, the delivery address, the driver and the way they went. */
const props = defineProps<{ settings: MapSettings; origin: MapPoint | null; destination: MapPoint | null; courier: MapPoint | null; route: MapPoint[] }>();
const { t } = useI18n();
const element = useTemplateRef("element");

const pin = (color: string, pulse = false) =>
  `<span style="display:block;width:18px;height:18px;border-radius:999px;border:3px solid #fff;box-shadow:0 1px 4px rgb(0 0 0/.35);background:${color}"${pulse ? ' class="animate-pulse"' : ""}></span>`;

let remove = () => {};

async function draw() {
  // Leaflet touches `window` when it loads: import it in the browser only.
  const L = await import("leaflet");
  remove();
  if (!element.value) return;
  const map = L.map(element.value, { scrollWheelZoom: false });
  remove = () => {
    map.remove();
    remove = () => {};
  };
  L.tileLayer(props.settings.tileUrl, { maxZoom: 19, attribution: props.settings.attribution }).addTo(map);
  const points: [number, number][] = [];
  const add = (p: MapPoint | null, color: string, label: string, pulse = false) => {
    if (!p) return;
    const at: [number, number] = [p.latitude, p.longitude];
    points.push(at);
    L.marker(at, { icon: L.divIcon({ className: "", html: pin(color, pulse), iconSize: [18, 18], iconAnchor: [9, 9] }), keyboard: false })
      .bindTooltip(label)
      .addTo(map);
  };
  if (props.route.length > 1) {
    const line = props.route.map((p): [number, number] => [p.latitude, p.longitude]);
    L.polyline(line, { color: "#10b981", weight: 4, opacity: 0.8 }).addTo(map);
    points.push(...line);
  }
  add(props.origin, "#78716c", t("Kho của shop"));
  add(props.destination, "#ef4444", t("Địa chỉ nhận hàng"));
  add(props.courier, "#10b981", t("Tài xế"), true);
  if (points.length === 1) map.setView(points[0]!, 15);
  else if (points.length > 1) map.fitBounds(L.latLngBounds(points), { padding: [24, 24], maxZoom: 16 });
}

onMounted(draw);
// Drawn again when the points change (live refresh).
watch(() => JSON.stringify([props.origin, props.destination, props.courier, props.route.length]), draw);
onBeforeUnmount(() => remove());
</script>

<template>
  <div ref="element" class="relative z-0 h-72 w-full overflow-hidden rounded-lg border border-line" role="img" :aria-label="t('Bản đồ giao hàng')" />
</template>
