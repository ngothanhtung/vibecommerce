<script setup lang="ts">
import { PackageSearch, SlidersHorizontal, X } from "@lucide/vue";
import type { Facet, ProductList } from "#shared/types/store";
import { formatMoney } from "#shared/utils/format";
import { readListingParams } from "#shared/utils/listing";

const PAGE_SIZE = 24;

/**
 * Products of a category, a brand or a search with the storefront's filters (sub-categories, brands, price) and sorting,
 * all kept in the address so listings can be shared and crawled.
 */
const props = defineProps<{ scope: { category?: number; brand?: number; q?: string } }>();
const { t, currency } = useI18n();
const { get } = useApi();
const route = useRoute();
const params = computed(() => readListingParams(route.query));

const { data: list, status } = await usePageData(
  `listing:${route.path}`,
  () => get<ProductList>("/api/store/products", { ...props.scope, ...params.value, pageSize: PAGE_SIZE, facets: true }),
  { watch: [params, () => props.scope.q] },
);
const pending = computed(() => status.value === "pending");
watch(
  () => params.value.page,
  () => window.scrollTo({ top: 0 }),
);

/** Writes changed query parameters to the address (back to page 1). */
function update(changes: Record<string, string | null>) {
  const query = { ...route.query, page: undefined, ...Object.fromEntries(Object.entries(changes).map(([k, v]) => [k, v ?? undefined])) };
  void navigateTo({ path: route.path, query });
}

const open = ref(false);
const facets = computed(() => list.value?.facets);
const groups = computed(() => {
  const all: { key: "categories" | "brands"; title: string; facets: Facet[] }[] = [
    { key: "categories", title: t("Categories"), facets: facets.value?.categories ?? [] },
    { key: "brands", title: t("Brands"), facets: props.scope.brand ? [] : (facets.value?.brands ?? []) },
  ];
  return all.filter((g) => g.facets.length > 0);
});
const selected = (key: "categories" | "brands") => (params.value[key] ?? "").split(",").filter(Boolean);
function toggle(key: "categories" | "brands", slug: string) {
  const current = selected(key);
  const next = current.includes(slug) ? current.filter((s) => s !== slug) : [...current, slug];
  update({ [key]: next.join(",") || null });
}
const hasFilters = computed(() => Boolean(params.value.categories || params.value.brands || params.value.minPrice || params.value.maxPrice));

// The boxes are in the shown currency, the address and the API in the store's.
const shown = (value: number | undefined) => (value ? String(Number((value * currency.rate).toFixed(currency.decimals))) : "");
const typed = (value: string | undefined) => (Number(value) > 0 ? String(Number((Number(value) / currency.rate).toFixed(4))) : null);
function applyPrices(e: Event) {
  const values = formValues(e.currentTarget);
  update({ minPrice: typed(values.minPrice), maxPrice: typed(values.maxPrice) });
}
function sort(e: Event) {
  const value = (e.target as HTMLSelectElement).value;
  update({ sort: value === "price-asc" ? null : value });
}
</script>

<template>
  <div v-if="list" class="grid gap-10 lg:grid-cols-[15rem_1fr]">
    <aside>
      <template v-if="facets">
        <button type="button" class="btn-outline w-full lg:hidden" :aria-expanded="open" @click="open = !open"><SlidersHorizontal class="size-4" /> {{ t("Filters") }}</button>
        <div class="space-y-8 lg:block" :class="[open ? 'mt-4 block' : 'hidden', { 'opacity-60': pending }]">
          <button
            v-if="hasFilters"
            type="button"
            class="flex items-center gap-1 text-sm text-accent hover:underline"
            @click="update({ categories: null, brands: null, minPrice: null, maxPrice: null })"
          >
            <X class="size-4" /> {{ t("Clear filters") }}
          </button>
          <fieldset v-for="group in groups" :key="group.key">
            <legend class="mb-3 text-sm font-semibold">{{ group.title }}</legend>
            <div class="space-y-2">
              <label v-for="f in group.facets" :key="f.id" class="flex cursor-pointer items-center gap-2.5 text-sm text-stone-700">
                <input type="checkbox" :name="group.key" class="size-4 accent-brand" :checked="selected(group.key).includes(f.slug)" @change="toggle(group.key, f.slug)" />
                <span class="flex-1">{{ f.name }}</span>
                <span class="text-xs text-muted">{{ f.count }}</span>
              </label>
            </div>
          </fieldset>
          <form v-if="facets.maxPrice > facets.minPrice" @submit.prevent="applyPrices">
            <p class="mb-1 text-sm font-semibold">{{ t("Price range") }}</p>
            <p class="mb-3 text-xs text-muted">{{ formatMoney(facets.minPrice, currency) }} – {{ formatMoney(facets.maxPrice, currency) }}</p>
            <div class="flex items-center gap-2">
              <input
                name="minPrice"
                type="number"
                min="0"
                step="any"
                inputmode="decimal"
                :placeholder="t('From')"
                :aria-label="t('From')"
                :value="shown(params.minPrice)"
                class="input px-2.5 py-2"
              />
              <span class="text-muted">–</span>
              <input
                name="maxPrice"
                type="number"
                min="0"
                step="any"
                inputmode="decimal"
                :placeholder="t('To')"
                :aria-label="t('To')"
                :value="shown(params.maxPrice)"
                class="input px-2.5 py-2"
              />
            </div>
            <button type="submit" class="btn-outline mt-3 w-full py-2">{{ t("Apply") }}</button>
          </form>
        </div>
      </template>
    </aside>
    <div>
      <div class="mb-6 flex items-center justify-between gap-4">
        <p class="text-sm text-muted">{{ t("{0} products", list.total) }}</p>
        <label class="flex items-center gap-2 text-sm">
          <span class="text-muted">{{ t("Sort by") }}</span>
          <select class="input w-auto py-2" :value="params.sort ?? 'price-asc'" @change="sort">
            <option value="price-asc">{{ t("Price: low to high") }}</option>
            <option value="price-desc">{{ t("Price: high to low") }}</option>
            <option value="newest">{{ t("Newest") }}</option>
            <option value="name">{{ t("Name A–Z") }}</option>
          </select>
        </label>
      </div>
      <h2 class="sr-only">{{ t("Products") }}</h2>
      <div v-if="list.items.length === 0" class="card flex flex-col items-center gap-3 px-6 py-16 text-center text-muted">
        <PackageSearch class="size-10" />
        <p>{{ t("No products match.") }}</p>
      </div>
      <ProductGrid v-else :products="list.items" :columns="3" :eager="2" :class="{ 'opacity-60': pending }" />
      <PageNumbers :page="list.page" :page-size="list.pageSize" :total="list.total" />
    </div>
  </div>
</template>
