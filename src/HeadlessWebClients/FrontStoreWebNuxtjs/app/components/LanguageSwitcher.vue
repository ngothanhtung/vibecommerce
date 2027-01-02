<script setup lang="ts">
import { Globe } from "@lucide/vue";
import { localePath, prefixOf } from "#shared/utils/locale";

/** Opens the same page in another language (its own address). */
const { t, culture } = useI18n();
const { store } = useLayoutData().value;
const router = useRouter();

function pick(e: Event) {
  const language = (e.target as HTMLSelectElement).value;
  window.location.assign(localePath(prefixOf(language, store), router.currentRoute.value.fullPath));
}
</script>

<template>
  <label class="relative hidden items-center sm:flex">
    <span class="sr-only">{{ t("Language") }}</span>
    <Globe class="pointer-events-none absolute left-3 size-4 text-muted" />
    <select
      :value="culture"
      class="cursor-pointer appearance-none rounded-full bg-transparent py-2 pl-9 pr-3 text-sm font-medium hover:bg-stone-100 focus:outline-none"
      @change="pick"
    >
      <option v-for="c in store.cultures" :key="c.id" :value="c.id">{{ c.name }}</option>
    </select>
  </label>
</template>
