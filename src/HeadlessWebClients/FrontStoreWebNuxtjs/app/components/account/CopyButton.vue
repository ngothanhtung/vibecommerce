<script setup lang="ts">
import { Check, Copy } from "@lucide/vue";

const props = defineProps<{ value: string }>();
const { t } = useI18n();
const copied = ref(false);
async function copy() {
  await navigator.clipboard.writeText(props.value);
  copied.value = true;
  setTimeout(() => (copied.value = false), 1500);
}
</script>

<template>
  <button type="button" class="btn-outline shrink-0" :disabled="!value" @click="copy">
    <component :is="copied ? Check : Copy" class="size-4" /> {{ copied ? t("Đã sao chép") : t("Sao chép") }}
  </button>
</template>
