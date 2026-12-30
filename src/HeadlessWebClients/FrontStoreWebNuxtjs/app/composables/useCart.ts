import type { Cart } from "#shared/types/store";

/** The number on the cart in the header. */
export function useCartCount() {
  const count = useState("cart-count", () => 0);
  return {
    count,
    load: async () => {
      count.value = await $fetch<{ count: number }>("/api/cart-count").then((r) => r.count, () => 0);
    },
    set: (cart: Cart) => {
      count.value = cart.itemCount;
    },
  };
}
