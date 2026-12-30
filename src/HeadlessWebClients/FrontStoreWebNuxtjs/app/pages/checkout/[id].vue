<script setup lang="ts">
import { Banknote, CreditCard, Gift, LoaderCircle, Lock, MapPin, Plus, Ticket, Truck, X } from "@lucide/vue";
import type { ActionResult, AddressInput, Checkout, Country, DeliveryRequest, OrderPayment, PaymentMethod, SavedAddress, ShippingQuote } from "#shared/types/store";
import { addressLine } from "#shared/utils/format";

/** Payment flows this web client can complete: cash on delivery and redirect gateways (MoMo, Ngân Lượng). */
const SUPPORTED_FLOWS = ["offline", "redirect"];

const { t, number } = useI18n();
const { find, get, call } = useApi();
const id = String(useRoute().params.id);
const path = `/api/shop/checkouts/${encodeURIComponent(id)}`;
usePageSeo({ title: t("Thanh toán"), index: false });

const { data: page } = await usePageData(`checkout:${id}`, async () => {
  const checkout = await find<Checkout>(path);
  if (!checkout || checkout.isOrdered) return { checkout, addresses: [], countries: [], methods: [] };
  const [addresses, countries, methods] = await Promise.all([
    get<SavedAddress[]>("/api/shop/me/addresses"),
    get<Country[]>("/api/store/countries"),
    get<PaymentMethod[]>("/api/shop/payment-methods"),
  ]);
  return { checkout, addresses, countries, methods: methods.filter((m) => m.availableInApi && m.flow && SUPPORTED_FLOWS.includes(m.flow)) };
});
if (page.value?.checkout?.isOrdered) await navigateTo("/account/orders");

const addresses = page.value?.addresses ?? [];
const countries = page.value?.countries ?? [];
const methods = page.value?.methods ?? [];

const addressId = ref<number | "new">((addresses.find((a) => a.isDefaultShipping) ?? addresses[0])?.id ?? "new");
const draft = ref(emptyAddress(countries));
const address = computed(() => {
  if (addressId.value !== "new") return { shippingAddressId: addressId.value };
  return isAddressComplete(draft.value, countries) ? { shippingAddress: draft.value as AddressInput } : null;
});

// The last answer holds every total; before the first quote it is the checkout as it was opened.
const current = ref(page.value?.checkout ?? null);
const quote = ref<ShippingQuote | null>(null);
const shippingMethod = ref(current.value?.shippingMethod ?? null);
const quoteError = ref<string | null>(null);
const quoting = ref(false);
const payment = ref(methods[0]?.id ?? "");
const note = ref("");
const error = ref<string | null>(null);
const giftCardError = ref<string | null>(null);
const placing = useTask();
const changing = useTask();

const checkout = computed(() => current.value!);
const points = computed(() => current.value?.rewardPoints);

/** Shipping methods and totals for the address; also selects the method on the checkout. */
let asked = 0;
async function askQuote() {
  if (!address.value) return;
  const turn = ++asked;
  quoting.value = true;
  const result = await call<ShippingQuote>(`${path}/shipping-quote`, { body: { ...address.value, shippingMethod: shippingMethod.value } });
  // Something else was picked meanwhile.
  if (turn !== asked) return;
  quoting.value = false;
  quote.value = result.ok ? result.data : null;
  quoteError.value = result.ok ? null : result.error;
  if (result.ok) {
    current.value = result.data.checkout;
    shippingMethod.value = result.data.selectedShippingMethod;
  }
}

// Asked again whenever the address changes; a typed address waits for a pause.
let timer: ReturnType<typeof setTimeout> | undefined;
onMounted(() =>
  watch(
    () => JSON.stringify(address.value),
    () => {
      clearTimeout(timer);
      asked++;
      quote.value = null;
      quoteError.value = null;
      quoting.value = false;
      if (address.value) timer = setTimeout(askQuote, addressId.value === "new" ? 600 : 0);
    },
    { immediate: true },
  ),
);
onBeforeUnmount(() => clearTimeout(timer));

function pickShipping(name: string) {
  shippingMethod.value = name;
  void askQuote();
}

/** Reward points and gift cards answer with the checkout and its new totals. */
function change(target: Ref<string | null>, request: () => Promise<ActionResult<Checkout>>) {
  return changing.run(async () => {
    target.value = null;
    const result = await request();
    if (result.ok) current.value = result.data;
    else target.value = result.error;
  });
}

async function useRewardPoints(e: Event) {
  const box = e.target as HTMLInputElement;
  await change(error, () => call<Checkout>(`${path}/reward-points`, { method: "PUT", body: { use: box.checked } }));
  box.checked = points.value?.use ?? false;
}

async function applyGiftCard(e: Event) {
  const form = e.currentTarget as HTMLFormElement;
  const code = formValues(form).giftCardCode?.trim();
  if (!code) return;
  await change(giftCardError, () => call<Checkout>(`${path}/gift-cards`, { body: { code } }));
  if (!giftCardError.value) form.reset();
}

const removeGiftCard = (code: string) => change(giftCardError, () => call<Checkout>(`${path}/gift-cards/${encodeURIComponent(code)}`, { method: "DELETE" }));

// Reward points and gift cards cover the order (known once shipping is quoted): placed without a payment method.
const noPayment = computed(() => Boolean(quote.value) && !checkout.value.paymentRequired);
const method = computed(() => (noPayment.value ? "NoPayment" : payment.value));
const canPlace = computed(() => Boolean(address.value && quote.value && shippingMethod.value && method.value) && !quoting.value && !placing.pending.value && !changing.pending.value);

const place = () =>
  placing.run(async () => {
    if (!address.value) return;
    error.value = null;
    const delivery: DeliveryRequest = { ...address.value, shippingMethod: shippingMethod.value, useShippingAddressAsBillingAddress: true, orderNote: note.value.trim() || null };
    const result = await call<OrderPayment>(`/api/checkouts/${encodeURIComponent(id)}/order`, { body: { delivery, paymentMethod: method.value } });
    if (!result.ok) {
      error.value = result.error;
      return;
    }
    const { payment: outcome, orderId } = result.data;
    if (outcome.status === "redirect" && outcome.redirectUrl) window.location.href = outcome.redirectUrl;
    else if (outcome.status === "failed") error.value = outcome.message || t("Thanh toán không thành công.");
    else await navigateTo(`/checkout/complete/${orderId}`);
  });

const choice = (active: boolean) => ["flex cursor-pointer gap-3 rounded-xl border p-4", active ? "border-brand bg-brand-soft/50" : "border-line"];
</script>

<template>
  <NotFound v-if="!page?.checkout || !current" />
  <div v-else class="container-page py-10">
    <h1 class="text-4xl font-semibold">{{ t("Thanh toán") }}</h1>
    <WidgetSlot :zone="ZONE.checkoutTop" inset />
    <div class="mt-8 grid gap-10 lg:grid-cols-[1fr_26rem]">
      <div class="space-y-6">
        <CheckoutStep :n="1" :title="t('Địa chỉ giao hàng')">
          <div class="space-y-3">
            <label v-for="a in addresses" :key="a.id" :class="choice(addressId === a.id)">
              <input v-model="addressId" type="radio" name="address" class="mt-1 accent-brand" :value="a.id" />
              <span class="text-sm">
                <span class="font-medium">{{ a.contactName }} · {{ a.phone }}</span>
                <span class="mt-0.5 flex items-start gap-1.5 text-muted"><MapPin class="mt-0.5 size-3.5 shrink-0" /> {{ addressLine(a) }}</span>
              </span>
            </label>
            <label :class="choice(addressId === 'new')" class="items-center">
              <input v-model="addressId" type="radio" name="address" class="accent-brand" value="new" />
              <span class="flex items-center gap-1.5 text-sm font-medium"><Plus class="size-4" /> {{ t("Địa chỉ mới") }}</span>
            </label>
            <div v-if="addressId === 'new'" class="pt-2"><AddressFields v-model="draft" :countries="countries" /></div>
          </div>
        </CheckoutStep>

        <CheckoutStep :n="2" :title="t('Phương thức vận chuyển')">
          <p v-if="!address" class="text-sm text-muted">{{ t("Nhập địa chỉ giao hàng để xem phí vận chuyển.") }}</p>
          <p v-else-if="quoteError" class="alert-error">{{ quoteError }}</p>
          <p v-else-if="!quote" class="flex items-center gap-2 text-sm text-muted"><LoaderCircle class="size-4 animate-spin" /> {{ t("Đang tính phí vận chuyển…") }}</p>
          <div v-else class="space-y-3" :class="{ 'opacity-60': quoting }">
            <label v-for="o in quote.shippingOptions" :key="o.name" :class="choice(shippingMethod === o.name)" class="items-center">
              <input type="radio" name="shipping" class="accent-brand" :checked="shippingMethod === o.name" @change="pickShipping(o.name)" />
              <Truck class="size-5 text-muted" />
              <span class="flex-1 text-sm">
                <span class="font-medium">{{ o.name }}</span>
                <span v-if="o.description" class="block text-muted">{{ o.description }}</span>
              </span>
              <span class="text-sm font-medium">{{ o.price > 0 ? o.priceText : t("Miễn phí") }}</span>
            </label>
          </div>
        </CheckoutStep>

        <CheckoutStep :n="3" :title="t('Phương thức thanh toán')">
          <p v-if="noPayment" class="flex items-center gap-2 rounded-xl border border-line p-4 text-sm">
            <Ticket class="size-5 text-brand" /> {{ t("Thẻ quà tặng và điểm thưởng đã trả toàn bộ đơn hàng, không cần thanh toán thêm.") }}
          </p>
          <p v-else-if="methods.length === 0" class="alert-error">{{ t("Chưa có phương thức thanh toán nào dùng được.") }}</p>
          <div v-else class="space-y-3">
            <label v-for="m in methods" :key="m.id" :class="choice(payment === m.id)" class="items-center">
              <input v-model="payment" type="radio" name="payment" class="accent-brand" :value="m.id" />
              <component :is="m.flow === 'offline' ? Banknote : CreditCard" class="size-5 text-muted" />
              <span class="text-sm font-medium">{{ m.name }}</span>
              <span v-if="m.flow === 'redirect'" class="ml-auto text-xs text-muted">{{ t("Chuyển đến cổng thanh toán") }}</span>
            </label>
          </div>
          <label class="label mt-6" for="note">{{ t("Ghi chú đơn hàng") }}</label>
          <textarea id="note" v-model="note" class="input min-h-24" maxlength="1000" :placeholder="t('Ví dụ: giao giờ hành chính')" />
        </CheckoutStep>
      </div>

      <div class="h-fit space-y-6 lg:sticky lg:top-24">
        <aside class="card p-6">
          <h2 class="font-sans text-lg font-semibold">{{ t("Đơn hàng của bạn") }}</h2>
          <ul class="mt-5 space-y-4">
            <li v-for="item in checkout.items" :key="item.productId" class="flex gap-3">
              <ThumbnailImage :src="item.imageUrl" sizes="64px" class="size-16 rounded-lg">
                <span class="absolute right-0.5 top-0.5 flex size-5 items-center justify-center rounded-full bg-ink text-[11px] text-white">{{ item.quantity }}</span>
              </ThumbnailImage>
              <div class="flex-1 text-sm">
                <p class="font-medium">{{ item.productName }}</p>
                <p v-if="item.giftCardType" class="text-muted">
                  {{ item.giftCardType === "virtual" ? t("Thẻ quà tặng điện tử") : t("Thẻ quà tặng vật lý") }}{{ item.giftCardRecipient ? `: ${item.giftCardRecipient}` : "" }}
                </p>
                <p v-if="item.options.length > 0" class="text-muted">{{ item.options.map((o) => `${o.key}: ${o.value}`).join(" · ") }}</p>
              </div>
              <p class="text-sm">{{ item.priceText }}</p>
            </li>
          </ul>

          <div v-if="points" class="mt-6 rounded-xl border border-line p-4 text-sm">
            <label class="flex items-start gap-3" :class="points.usablePoints > 0 || points.use ? 'cursor-pointer' : 'opacity-60'">
              <input
                type="checkbox"
                class="mt-0.5 accent-brand"
                :checked="points.use"
                :disabled="changing.pending.value || (points.usablePoints === 0 && !points.use)"
                @change="useRewardPoints"
              />
              <span class="flex-1">
                <span class="flex items-center gap-1.5 font-medium">
                  <Gift class="size-4 text-brand" />
                  {{ points.usablePoints > 0 ? t("Dùng {0} điểm thưởng (−{1})", number(points.usablePoints), points.usableAmountText) : t("Dùng điểm thưởng") }}
                </span>
                <span class="mt-0.5 block text-muted">{{ t("Số dư: {0} điểm", number(points.balance)) }}</span>
                <span v-if="points.minimumToUse > 0 && points.balance < points.minimumToUse" class="mt-0.5 block text-muted">
                  {{ t("Cần tối thiểu {0} điểm mới dùng được.", number(points.minimumToUse)) }}
                </span>
              </span>
            </label>
          </div>

          <div v-if="checkout.giftCards.enabled || checkout.giftCards.applied.length > 0" class="mt-4 rounded-xl border border-line p-4 text-sm">
            <p class="flex items-center gap-1.5 font-medium"><Ticket class="size-4 text-brand" /> {{ t("Thẻ quà tặng") }}</p>
            <div v-for="card in checkout.giftCards.applied" :key="card.code" class="mt-2 flex items-start justify-between gap-3">
              <span>
                <span class="font-mono">{{ card.code }}</span
                >: −{{ card.amountText }}
                <span class="block text-muted">{{ t("Số dư sau đơn này: {0}", card.remainingAfterText) }}</span>
              </span>
              <button type="button" class="text-muted hover:text-danger" :disabled="changing.pending.value" :aria-label="t('Bỏ thẻ {0}', card.code)" @click="removeGiftCard(card.code)">
                <X class="size-4" />
              </button>
            </div>
            <form v-if="checkout.giftCards.enabled" class="mt-3 flex gap-2" @submit.prevent="applyGiftCard">
              <input name="giftCardCode" class="input" maxlength="64" autocomplete="off" :placeholder="t('Nhập mã thẻ quà tặng')" :aria-label="t('Mã thẻ quà tặng')" />
              <button type="submit" class="btn-outline shrink-0" :disabled="changing.pending.value">{{ t("Áp dụng") }}</button>
            </form>
            <p v-if="giftCardError" class="mt-2 text-danger">{{ giftCardError }}</p>
          </div>

          <dl class="mt-6 space-y-3 border-t border-line pt-5 text-sm">
            <div class="flex justify-between">
              <dt class="text-muted">{{ t("Tạm tính") }}</dt>
              <dd>{{ checkout.subTotalText }}</dd>
            </div>
            <div v-if="checkout.discount > 0" class="flex justify-between text-emerald-700">
              <dt>{{ t("Giảm giá") }} {{ checkout.couponCode && `(${checkout.couponCode})` }}</dt>
              <dd>−{{ checkout.discountText }}</dd>
            </div>
            <div class="flex justify-between">
              <dt class="text-muted">{{ t("Phí vận chuyển") }}</dt>
              <dd>{{ quote ? checkout.shippingAmountText : "—" }}</dd>
            </div>
            <div v-if="checkout.taxAmount" class="flex justify-between">
              <dt class="text-muted">{{ checkout.isProductPriceIncludeTax ? t("Đã gồm thuế") : t("Thuế") }}</dt>
              <dd>{{ checkout.taxAmountText }}</dd>
            </div>
            <div v-if="points && points.redeemedPoints > 0" class="flex justify-between text-emerald-700">
              <dt>{{ t("Điểm thưởng ({0} điểm)", number(points.redeemedPoints)) }}</dt>
              <dd>−{{ points.redeemedAmountText }}</dd>
            </div>
            <div v-if="checkout.giftCards.amount > 0" class="flex justify-between text-emerald-700">
              <dt>{{ t("Thẻ quà tặng") }}</dt>
              <dd>−{{ checkout.giftCards.amountText }}</dd>
            </div>
            <div class="flex justify-between border-t border-line pt-3 text-base font-semibold">
              <dt>{{ t("Tổng cộng") }}</dt>
              <dd>{{ checkout.orderTotalText }}</dd>
            </div>
          </dl>
          <p v-if="checkout.chargedTotalText" class="mt-3 text-sm text-muted">{{ t("Giá đang hiển thị là giá quy đổi. Bạn sẽ thanh toán {0}.", checkout.chargedTotalText) }}</p>
          <p v-if="points?.pointsToEarn" class="mt-3 flex items-center gap-1.5 text-sm text-muted">
            <Gift class="size-4" /> {{ t("Bạn sẽ nhận {0} điểm thưởng với đơn hàng này.", number(points.pointsToEarn)) }}
          </p>
          <p v-if="checkout.couponError" class="mt-3 text-sm text-danger">{{ checkout.couponError }}</p>
          <p v-if="error" class="alert-error mt-4" role="alert">{{ error }}</p>
          <button type="button" class="btn-primary mt-6 w-full py-3" :disabled="!canPlace" @click="place">
            <LoaderCircle v-if="placing.pending.value" class="size-4 animate-spin" />
            <Lock v-else class="size-4" />
            {{ t("Đặt hàng") }}
          </button>
        </aside>
        <WidgetSlot :zone="ZONE.checkoutSidebar" inset />
      </div>
    </div>
  </div>
</template>
