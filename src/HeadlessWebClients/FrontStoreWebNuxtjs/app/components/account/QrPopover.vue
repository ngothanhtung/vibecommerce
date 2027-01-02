<script setup lang="ts">
import { Download, QrCode } from "@lucide/vue";

/** "QR" button opening the code (PNG data URL) with a download link, in a popover (top layer: never clipped by a scrolling table). */
defineProps<{ src: string; name: string }>();
const { t } = useI18n();
const id = useId();
</script>

<template>
  <button type="button" class="btn-outline shrink-0" :popovertarget="id" :title="t('QR code')"><QrCode class="size-4" /> <span class="sr-only sm:not-sr-only">QR</span></button>
  <div :id="id" popover="auto" class="card m-auto w-64 space-y-3 p-4 shadow-xl backdrop:bg-black/30">
    <img :src="src" :alt="t('QR code')" class="aspect-square w-full" />
    <a class="btn-outline w-full justify-center" :href="src" :download="`${name}.png`"><Download class="size-4" /> {{ t("Download") }}</a>
  </div>
</template>
