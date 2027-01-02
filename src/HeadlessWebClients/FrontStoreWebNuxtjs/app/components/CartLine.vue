<script setup lang="ts">
import { Gift, LoaderCircle, Minus, Plus, Trash2 } from "@lucide/vue";
import type { Cart, CartItem } from "#shared/types/store";

const props = defineProps<{ item: CartItem }>();
const emit = defineEmits<{ changed: [cart: Cart]; error: [message: string | null] }>();
const { t } = useI18n();
const { call } = useApi();
const { pending, run } = useTask();
const giftCard = useTask();
const editing = ref(false);

const path = `/api/shop/cart/items/${props.item.id}`;
const isVirtual = computed(() => props.item.giftCardType === "virtual");

const setQuantity = (quantity: number) =>
  run(async () => {
    const result = await (quantity < 1 ? call<Cart>(path, { method: "DELETE" }) : call<Cart>(path, { method: "PUT", body: { quantity } }));
    emit("error", result.ok ? null : result.error);
    if (result.ok) emit("changed", result.data);
  });

/** Who the gift cards of the line are for (emails only for e-gift cards). */
function saveRecipient(e: Event) {
  const values = formValues(e.currentTarget);
  const text = (name: string) => values[name]?.trim() || null;
  void giftCard.run(async () => {
    const body = { recipientName: text("recipientName"), recipientEmail: text("recipientEmail"), senderName: text("senderName"), senderEmail: text("senderEmail"), message: text("message") };
    const result = await call<Cart>(`${path}/gift-card`, { method: "PUT", body });
    emit("error", result.ok ? null : result.error);
    if (!result.ok) return;
    editing.value = false;
    emit("changed", result.data);
  });
}
</script>

<template>
  <li class="flex gap-4 py-6" :class="{ 'opacity-60': pending }">
    <ThumbnailImage :src="item.imageUrl" sizes="112px" class="size-24 rounded-xl sm:size-28" />
    <div class="flex flex-1 flex-col">
      <div class="flex justify-between gap-4">
        <div>
          <p class="font-medium">{{ item.productName }}</p>
          <p v-if="item.options.length > 0" class="mt-1 text-sm text-muted">{{ item.options.map((o) => `${o.name}: ${o.value}`).join(" · ") }}</p>
          <p class="mt-1 text-sm">{{ item.priceText }}</p>
          <p v-if="!item.isAvailable" class="mt-1 text-sm text-danger">{{ t("Not enough stock for this product.") }}</p>
          <div v-if="item.isGiftCard" class="mt-2 text-sm">
            <button type="button" class="flex items-center gap-1.5 text-left hover:underline" :aria-expanded="editing" @click="editing = !editing">
              <Gift class="size-4" />
              {{ isVirtual ? t("E-gift card") : t("Physical gift card") }}: {{ item.giftCard?.recipientName || item.giftCard?.recipientEmail || t("For me") }}
            </button>
            <form v-if="editing" class="mt-3 grid gap-2 sm:grid-cols-2" @submit.prevent="saveRecipient">
              <input name="recipientName" class="input" maxlength="450" :placeholder="t('Recipient\'s name')" :aria-label="t('Recipient\'s name')" :value="item.giftCard?.recipientName" />
              <input
                v-if="isVirtual"
                name="recipientEmail"
                type="email"
                class="input"
                maxlength="450"
                :placeholder="t('Recipient\'s email')"
                :aria-label="t('Recipient\'s email')"
                :value="item.giftCard?.recipientEmail"
              />
              <input name="senderName" class="input" maxlength="450" :placeholder="t('Your name')" :aria-label="t('Your name')" :value="item.giftCard?.senderName" />
              <input
                v-if="isVirtual"
                name="senderEmail"
                type="email"
                class="input"
                maxlength="450"
                :placeholder="t('Your email')"
                :aria-label="t('Your email')"
                :value="item.giftCard?.senderEmail"
              />
              <textarea name="message" rows="2" class="input sm:col-span-2" maxlength="2000" :placeholder="t('Message')" :aria-label="t('Message')" :value="item.giftCard?.message ?? ''" />
              <p class="text-xs text-muted sm:col-span-2">{{ t("Left empty, the gift card is for you. Each unit is one gift card.") }}</p>
              <div class="sm:col-span-2">
                <button type="submit" class="btn-outline" :disabled="giftCard.pending.value">
                  <LoaderCircle v-if="giftCard.pending.value" class="size-4 animate-spin" />
                  <template v-else>{{ t("Save") }}</template>
                </button>
              </div>
            </form>
          </div>
        </div>
        <p class="font-semibold">{{ item.lineTotalText }}</p>
      </div>
      <div class="mt-auto flex items-center justify-between pt-3">
        <div class="flex items-center rounded-full border border-line bg-white">
          <button type="button" class="p-2.5" :disabled="pending" :aria-label="t('Decrease')" @click="setQuantity(item.quantity - 1)"><Minus class="size-3.5" /></button>
          <span class="w-8 text-center text-sm">{{ item.quantity }}</span>
          <button type="button" class="p-2.5" :disabled="pending" :aria-label="t('Increase')" @click="setQuantity(item.quantity + 1)"><Plus class="size-3.5" /></button>
        </div>
        <button type="button" class="flex items-center gap-1.5 text-sm text-muted hover:text-danger" :disabled="pending" @click="setQuantity(0)"><Trash2 class="size-4" /> {{ t("Remove") }}</button>
      </div>
    </div>
  </li>
</template>
