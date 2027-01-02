<script setup lang="ts">
/** The currency prices are shown in; orders are charged in the store's. The server renders each page once per currency and reads this cookie. */
const { t, currency } = useI18n();
const { store } = useLayoutData().value;

function pick(e: Event) {
  const secure = window.location.protocol === "https:" ? "; secure" : "";
  document.cookie = `vibe_currency=${encodeURIComponent((e.target as HTMLSelectElement).value)}; path=/; max-age=${365 * 24 * 60 * 60}; samesite=lax${secure}`;
  window.location.reload();
}
</script>

<template>
  <label class="relative hidden items-center sm:flex">
    <span class="sr-only">{{ t("Currency") }}</span>
    <select
      :value="currency.code"
      class="cursor-pointer appearance-none rounded-full bg-transparent px-3 py-2 text-sm font-medium hover:bg-stone-100 focus:outline-none"
      @change="pick"
    >
      <option v-for="code in store.currencies" :key="code" :value="code">{{ code }}</option>
    </select>
  </label>
</template>
