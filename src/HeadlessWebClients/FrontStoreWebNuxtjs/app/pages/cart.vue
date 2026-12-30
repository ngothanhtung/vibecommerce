<script setup lang="ts">
import { ArrowRight, LoaderCircle, ShoppingBag, Tag } from "@lucide/vue";
import type { Cart, Checkout, CouponResult } from "#shared/types/store";
import { formatMoney } from "#shared/utils/format";

const { t, currency } = useI18n();
const { get, call } = useApi();
const { store } = useLayoutData().value;
const count = useCartCount();
usePageSeo({ title: t("Giỏ hàng"), index: false });

const { data: cart } = await usePageData("cart", () => get<Cart>("/api/shop/cart"));
function changed(next: Cart) {
  cart.value = next;
  count.set(next);
}

const error = ref<string | null>(null);
const coupon = ref<CouponResult | null>(null);
const couponError = ref<string | null>(null);
const checking = useTask();
const ordering = useTask();

/** Checks a coupon against the cart; the code is applied when the checkout is created. */
const applyCoupon = (e: Event) => {
  const code = formValues(e.currentTarget).code?.trim();
  if (!code) return;
  void checking.run(async () => {
    const result = await call<CouponResult>("/api/shop/cart/coupon", { body: { code } });
    coupon.value = result.ok ? result.data : null;
    couponError.value = result.ok ? null : result.error;
  });
};

/** Creates a checkout from the cart (signing in first) and opens it. */
const checkout = () =>
  ordering.run(async () => {
    error.value = null;
    const result = await call<Checkout>("/api/shop/checkouts", { body: { couponCode: coupon.value?.couponCode || null } });
    if (result.ok) await navigateTo(`/checkout/${result.data.id}`);
    else if (result.code === "unauthorized") await navigateTo({ path: "/login", query: { returnUrl: "/cart" } });
    else error.value = result.error;
  });
</script>

<template>
  <div class="container-page py-10">
    <h1 class="text-4xl font-semibold">{{ t("Giỏ hàng") }}</h1>
    <WidgetSlot :zone="ZONE.cartTop" inset />
    <div v-if="!cart || cart.items.length === 0" class="card mt-8 flex flex-col items-center gap-4 px-6 py-20 text-center">
      <ShoppingBag class="size-12 text-stone-300" />
      <p class="text-muted">{{ t("Giỏ hàng của bạn đang trống.") }}</p>
      <NuxtLink to="/search" class="btn-primary">{{ t("Tiếp tục mua sắm") }}</NuxtLink>
    </div>
    <div v-else class="mt-8 grid gap-10 lg:grid-cols-[1fr_24rem]">
      <div>
        <div v-if="error" class="alert-error mb-4" role="alert">{{ error }}</div>
        <ul class="divide-y divide-line border-y border-line">
          <CartLine v-for="item in cart.items" :key="item.id" :item="item" @changed="changed" @error="error = $event" />
        </ul>
      </div>

      <aside class="card h-fit p-6 lg:sticky lg:top-24">
        <h2 class="text-xl font-semibold">{{ t("Tóm tắt đơn hàng") }}</h2>

        <form class="mt-5" @submit.prevent="applyCoupon">
          <label class="label" for="coupon">{{ t("Mã giảm giá") }}</label>
          <div class="flex gap-2">
            <input id="coupon" name="code" class="input" :placeholder="t('Nhập mã')" />
            <button type="submit" class="btn-outline shrink-0" :disabled="checking.pending.value">
              <LoaderCircle v-if="checking.pending.value" class="size-4 animate-spin" />
              <template v-else>{{ t("Áp dụng") }}</template>
            </button>
          </div>
          <p v-if="couponError" class="mt-2 text-sm text-danger">{{ couponError }}</p>
          <p v-if="coupon" class="mt-2 flex items-center gap-1.5 text-sm text-emerald-700"><Tag class="size-4" /> {{ coupon.couponRuleName }}: −{{ coupon.discountText }}</p>
        </form>

        <dl class="mt-6 space-y-3 border-t border-line pt-5 text-sm">
          <div class="flex justify-between">
            <dt class="text-muted">{{ t("Tạm tính") }}</dt>
            <dd>{{ cart.subTotalText }}</dd>
          </div>
          <div v-if="cart.discount > 0" class="flex justify-between text-emerald-700">
            <dt>{{ t("Giảm giá") }}</dt>
            <dd>−{{ cart.discountText }}</dd>
          </div>
          <div v-if="coupon" class="flex justify-between text-emerald-700">
            <dt>{{ t("Mã giảm giá") }} ({{ coupon.couponCode }})</dt>
            <dd>−{{ coupon.discountText }}</dd>
          </div>
          <div class="flex justify-between text-muted">
            <dt>{{ t("Phí vận chuyển") }}</dt>
            <dd>{{ t("Tính ở bước thanh toán") }}</dd>
          </div>
          <div class="flex justify-between border-t border-line pt-3 text-base font-semibold">
            <dt>{{ t("Tổng cộng") }}</dt>
            <dd>{{ coupon ? formatMoney(Math.max(0, cart.subTotalWithDiscount - coupon.discountAmount), currency) : cart.subTotalWithDiscountText }}</dd>
          </div>
        </dl>
        <p v-if="!currency.isStore" class="mt-3 text-sm text-muted">{{ t("Giá bằng {0} là giá quy đổi, chỉ gần đúng. Bạn thanh toán bằng {1}.", currency.code, store.currency) }}</p>

        <button type="button" class="btn-primary mt-6 w-full py-3" :disabled="!cart.isValid || ordering.pending.value" @click="checkout">
          <LoaderCircle v-if="ordering.pending.value" class="size-4 animate-spin" />
          {{ t("Thanh toán") }} <ArrowRight class="size-4" />
        </button>
        <p v-if="!cart.isValid" class="mt-3 text-sm text-danger">{{ t("Vui lòng điều chỉnh các sản phẩm không còn đủ hàng.") }}</p>
      </aside>
    </div>
    <WidgetSlot :zone="ZONE.cartBottom" inset />
  </div>
</template>
