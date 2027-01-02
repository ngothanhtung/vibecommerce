import type { Cart } from "#shared/types/store";

/** The number on the cart in the header. */
export function useCartCount() {
  const count = useState("cart-count", () => 0);
  const { culture } = useI18n();
  return {
    count,
    load: async () => {
      const shopper = await $fetch<{ count: number; signedIn: boolean }>("/api/cart-count").catch(() => ({ count: 0, signedIn: false }));
      count.value = shopper.count;
      if (shopper.signedIn) startOwnPrices(culture);
    },
    set: (cart: Cart) => {
      count.value = cart.itemCount;
    },
  };
}
