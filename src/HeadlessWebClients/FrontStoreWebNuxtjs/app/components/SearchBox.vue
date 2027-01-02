<script setup lang="ts">
import { Search } from "@lucide/vue";
import { queryText } from "#shared/utils/listing";

const { t } = useI18n();
const router = useRouter();
// Shows what the search page was asked for. Other pages are shared by all visitors and have it empty.
const query = computed(() => (router.currentRoute.value.path === "/search" ? queryText(router.currentRoute.value.query, "q") : ""));

function search(e: Event) {
  const q = formValues(e.currentTarget).q?.trim();
  if (q) void navigateTo({ path: "/search", query: { q } });
}
</script>

<template>
  <form role="search" @submit.prevent="search">
    <label class="relative block">
      <span class="sr-only">{{ t("Search") }}</span>
      <Search class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
      <input name="q" type="search" :value="query" :placeholder="t('Search products…')" class="input rounded-full py-2 pl-9" />
    </label>
  </form>
</template>
