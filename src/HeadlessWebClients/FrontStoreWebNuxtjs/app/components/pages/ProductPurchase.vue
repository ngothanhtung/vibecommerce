<script setup lang="ts">
import { Check, Heart, ImageOff, LoaderCircle, Minus, Plus, ShoppingBag, Star } from "@lucide/vue";
import type { Cart, ProductDetail, ProductVariation } from "#shared/types/store";

const props = defineProps<{ product: ProductDetail }>();
const { t } = useI18n();
const { call } = useApi();
const cart = useCartCount();

const inStock = (v: Pick<ProductVariation, "isAllowToOrder" | "stockTrackingIsEnabled" | "stockQuantity">) => v.isAllowToOrder && (!v.stockTrackingIsEnabled || v.stockQuantity > 0);

const hasOptions = props.product.options.length > 0 && props.product.variations.length > 0;
// Start on the first variation that can be ordered, like the theme shop.
const start = props.product.variations.find(inStock) ?? props.product.variations[0];
const selection = ref<Record<string, string>>(Object.fromEntries((start?.options ?? []).map((o) => [o.optionName, o.value])));
const quantity = ref(1);
const imageIndex = ref(0);
const message = ref<FormMessage>(null);
const adding = useTask();
const saving = useTask();

const variation = computed(() => (hasOptions ? props.product.variations.find((v) => v.options.every((o) => selection.value[o.optionName] === o.value)) : undefined));
const item = computed(() => variation.value ?? props.product);
const ownPrice = useOwnPrices(() => [props.product.id, ...props.product.variations.map((v) => v.id)]);
const price = computed(() => ownPrice(item.value.id, item.value.price));
const outOfStock = computed(() => !inStock(item.value));
const canOrder = computed(() => (!hasOptions || Boolean(variation.value)) && !item.value.isCallForPricing && !outOfStock.value);

const images = computed(() => [...(variation.value?.images ?? []), ...props.product.images]);
const image = computed(() => images.value[Math.min(imageIndex.value, images.value.length - 1)]);

/** A value is available when some orderable variation has it together with the other selected values. */
const isAvailable = (optionName: string, value: string) =>
  props.product.variations.some(
    (v) => inStock(v) && v.options.every((o) => (o.optionName === optionName ? o.value === value : !selection.value[o.optionName] || selection.value[o.optionName] === o.value)),
  );

function choose(optionName: string, value: string) {
  selection.value = { ...selection.value, [optionName]: value };
  imageIndex.value = 0;
}

function setQuantity(e: Event) {
  const input = e.target as HTMLInputElement;
  quantity.value = Math.max(1, Math.floor(Number(input.value)) || 1);
  input.value = String(quantity.value);
}

const add = () =>
  adding.run(async () => {
    message.value = null;
    const result = await call<Cart>("/api/shop/cart/items", { body: { productId: item.value.id, quantity: quantity.value } });
    if (result.ok) cart.set(result.data);
    message.value = result.ok ? { ok: true, text: t("Đã thêm vào giỏ hàng.") } : { ok: false, text: result.error };
  });

const save = () =>
  saving.run(async () => {
    const result = await call("/api/shop/wishlist/items", { body: { productId: props.product.id } });
    // The wishlist belongs to an account.
    if (!result.ok && result.code === "unauthorized") return navigateTo({ path: "/login", query: { returnUrl: `/${props.product.slug}` } });
    message.value = result.ok ? { ok: true, text: t("Đã lưu vào danh sách yêu thích.") } : { ok: false, text: result.error };
  });

const isColor = (v: { display: string; displayType: string }) => v.displayType === "color" && v.display?.startsWith("#");
</script>

<template>
  <div class="grid gap-10 lg:grid-cols-2">
    <div>
      <div class="relative aspect-square overflow-hidden rounded-3xl bg-stone-100">
        <StoreImage v-if="image" :src="image.url" :alt="product.name" sizes="(min-width: 1024px) 50vw, 100vw" priority />
        <div v-else class="flex size-full items-center justify-center text-stone-300"><ImageOff class="size-12" /></div>
      </div>
      <div v-if="images.length > 1" class="mt-3 grid grid-cols-5 gap-3">
        <button
          v-for="(img, i) in images"
          :key="`${img.url}-${i}`"
          type="button"
          class="relative aspect-square overflow-hidden rounded-xl bg-stone-100 ring-2 ring-offset-2"
          :class="i === imageIndex ? 'ring-brand' : 'ring-transparent'"
          :aria-label="`${product.name} ${i + 1}`"
          :aria-pressed="i === imageIndex"
          @click="imageIndex = i"
        >
          <StoreImage :src="img.thumbnailUrl || img.url" alt="" sizes="(min-width: 1024px) 10vw, 20vw" />
        </button>
      </div>
    </div>

    <div class="lg:pt-4">
      <NuxtLink v-if="product.brand" :to="`/${product.brand.slug}`" class="text-sm font-semibold uppercase tracking-wider text-brand">{{ product.brand.name }}</NuxtLink>
      <h1 class="mt-2 text-3xl font-semibold sm:text-4xl">{{ product.name }}</h1>
      <p v-if="product.reviewsCount > 0 && product.ratingAverage != null" class="mt-2 flex items-center gap-1 text-sm text-muted">
        <Star class="size-4 fill-amber-400 text-amber-400" /> {{ product.ratingAverage.toFixed(1) }} · {{ t("{0} đánh giá", product.reviewsCount) }}
      </p>
      <div class="mt-5 flex items-center gap-3">
        <PriceTag :price="price" :call-for-pricing="item.isCallForPricing" large />
        <span v-if="price.percentOfSaving > 0" class="rounded-full bg-accent/10 px-2.5 py-1 text-xs font-semibold text-accent">-{{ price.percentOfSaving }}%</span>
      </div>
      <RichText v-if="product.shortDescription" :html="product.shortDescription" class="mt-5" />

      <template v-if="hasOptions">
        <fieldset v-for="option in product.options" :key="option.id" class="mt-6">
          <legend class="mb-2.5 text-sm font-medium">
            {{ option.name }}: <span class="text-muted">{{ selection[option.name] ?? "—" }}</span>
          </legend>
          <div class="flex flex-wrap gap-2">
            <template v-for="v in option.values" :key="v.value">
              <button
                v-if="isColor(v)"
                type="button"
                :title="v.value"
                :aria-label="v.value"
                :aria-pressed="selection[option.name] === v.value"
                class="size-9 rounded-full border-2 ring-2 ring-offset-2"
                :class="[selection[option.name] === v.value ? 'ring-ink' : 'ring-transparent', { 'opacity-40': !isAvailable(option.name, v.value) }]"
                :style="{ backgroundColor: v.display }"
                @click="choose(option.name, v.value)"
              />
              <button
                v-else
                type="button"
                :aria-pressed="selection[option.name] === v.value"
                class="min-w-12 rounded-full border px-4 py-2 text-sm transition"
                :class="[
                  selection[option.name] === v.value ? 'border-ink bg-ink text-white' : 'border-line bg-white hover:border-ink',
                  { 'text-stone-400 line-through': !isAvailable(option.name, v.value) },
                ]"
                @click="choose(option.name, v.value)"
              >
                {{ v.value }}
              </button>
            </template>
          </div>
        </fieldset>
      </template>

      <p class="mt-6 text-sm">
        <span v-if="hasOptions && !variation" class="text-muted">{{ t("Vui lòng chọn phiên bản.") }}</span>
        <span v-else-if="outOfStock" class="font-medium text-danger">{{ t("Hết hàng") }}</span>
        <span v-else class="flex items-center gap-1.5 text-emerald-700">
          <Check class="size-4" /> {{ item.stockTrackingIsEnabled ? t("Còn {0} sản phẩm", item.stockQuantity) : t("Còn hàng") }}
        </span>
      </p>

      <div class="mt-6 flex flex-wrap items-center gap-3">
        <div class="flex items-center rounded-full border border-line bg-white">
          <button type="button" class="p-3 disabled:opacity-40" :disabled="quantity <= 1" :aria-label="t('Giảm')" @click="quantity--"><Minus class="size-4" /></button>
          <input
            type="number"
            min="1"
            :value="quantity"
            class="w-12 bg-transparent text-center text-sm outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
            :aria-label="t('Số lượng')"
            @change="setQuantity"
          />
          <button type="button" class="p-3" :aria-label="t('Tăng')" @click="quantity++"><Plus class="size-4" /></button>
        </div>
        <button type="button" class="btn-primary flex-1 py-3 sm:flex-none sm:px-10" :disabled="!canOrder || adding.pending.value" @click="add">
          <LoaderCircle v-if="adding.pending.value" class="size-4 animate-spin" />
          <ShoppingBag v-else class="size-4" />
          {{ t("Thêm vào giỏ") }}
        </button>
        <button type="button" class="btn-outline p-3" :disabled="saving.pending.value" :aria-label="t('Thêm vào yêu thích')" @click="save"><Heart class="size-5" /></button>
      </div>

      <div v-if="message" class="mt-4" :class="message.ok ? 'alert-success' : 'alert-error'" role="status">
        {{ message.text }}
        <NuxtLink v-if="message.ok" to="/cart" class="font-medium underline">{{ t("Xem giỏ hàng") }}</NuxtLink>
      </div>

      <p v-if="product.categories.length > 0" class="mt-8 text-sm text-muted">
        {{ t("Danh mục") }}:
        <template v-for="(c, i) in product.categories" :key="c.id">
          <template v-if="i > 0">, </template><NuxtLink :to="`/${c.slug}`" class="hover:text-ink">{{ c.name }}</NuxtLink>
        </template>
      </p>
    </div>
  </div>
</template>
