<script setup lang="ts">
import type { Widget } from "#shared/types/store";
import type { ZoneKey } from "#shared/utils/zones";

/** One zone of a page: `<WidgetSlot :zone="ZONE.categoryTop" inset />`. Shows nothing when the zone is empty. */
const props = defineProps<{ zone: ZoneKey; inset?: boolean }>();
const { find } = useApi();
const { data: widgets } = await useAsyncData(`widgets:${props.zone}`, () => find<Widget[]>("/api/widgets", { zones: props.zone }));
</script>

<template>
  <WidgetList :widgets="widgets ?? []" :inset="inset" />
</template>
