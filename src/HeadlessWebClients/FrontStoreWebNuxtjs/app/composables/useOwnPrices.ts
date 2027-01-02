import type { OwnPrice, Price } from "#shared/types/store";
import { CULTURE_HEADER } from "#shared/utils/i18n";

/** The Store API answers at most this many at once. */
const BATCH = 200;

// Only used in the browser: nothing here is shared between visitors.
const prices = shallowRef(new Map<number, Price>());
/** Products on screen, and those already asked for. */
const wanted = new Map<number, number>();
const asked = new Set<number>();
let timer: ReturnType<typeof setTimeout> | undefined;
let culture = "";
let signedIn = false;

async function load() {
  const ids = [...wanted.keys()].filter((id) => !asked.has(id));
  if (!signedIn || ids.length === 0) return;
  for (const id of ids) asked.add(id);
  for (let i = 0; i < ids.length; i += BATCH) {
    try {
      const products = ids.slice(i, i + BATCH).join(",");
      const found = (await $fetch("/api/shop/me/prices", { query: { products }, headers: { [CULTURE_HEADER]: culture }, retry: false })) as OwnPrice[];
      if (found.length > 0) prices.value = new Map([...prices.value, ...found.map(({ productId, price }) => [productId, price] as const)]);
    } catch {
      // The public price stays; the cart shows the right one.
      return;
    }
  }
}

function schedule() {
  timer ??= setTimeout(() => {
    timer = undefined;
    void load();
  }, 0);
}

/** Somebody is signed in (known once the browser has asked for the cart; signing in or out loads the page anew). */
export function startOwnPrices(pageCulture: string) {
  culture = pageCulture;
  signedIn = true;
  schedule();
}

/**
 * Pages are shared by all visitors and carry the public prices. A signed-in shopper whose customer group has a price list
 * pays less: the browser asks for those prices once, for every product on the page together, and shows them instead.
 * Gives the shopper's own price of a product or variation, or the given one when they pay the public price.
 */
export function useOwnPrices(productIds: () => number[]) {
  let mine: number[] = [];
  const release = () => {
    for (const id of mine) {
      const left = (wanted.get(id) ?? 1) - 1;
      if (left > 0) wanted.set(id, left);
      else wanted.delete(id);
    }
    mine = [];
  };
  onMounted(() =>
    watch(
      () => productIds().join(","),
      () => {
        release();
        mine = productIds();
        for (const id of mine) wanted.set(id, (wanted.get(id) ?? 0) + 1);
        if (signedIn) schedule();
      },
      { immediate: true },
    ),
  );
  onBeforeUnmount(release);
  return (productId: number, price: Price) => prices.value.get(productId) ?? price;
}
