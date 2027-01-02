"use client";

import { useEffect, useSyncExternalStore } from "react";
import type { OwnPrice, Price } from "./types";

/**
 * Pages are shared by all visitors and carry the public prices. A signed-in shopper whose customer group has a price list
 * pays less: the browser asks for those prices once, for every product on the page together, and shows them instead.
 * Nothing is asked for visitors who are not signed in (components/own-prices.tsx switches this on).
 */
type Shopper = { culture: string; currency: string };

let shopper: Shopper | null = null;
let version = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
const prices = new Map<number, Price>();
/** Products on screen, and those already asked for. */
const wanted = new Map<number, number>();
const asked = new Set<number>();
const listeners = new Set<() => void>();

/** The Store API answers at most this many at once. */
const BATCH = 200;

function changed() {
  version++;
  for (const listener of listeners) listener();
}

export function setShopper(next: Shopper | null) {
  shopper = next;
  asked.clear();
  if (prices.size > 0) {
    prices.clear();
    changed();
  }
  if (next) schedule();
}

function schedule() {
  timer ??= setTimeout(() => {
    timer = undefined;
    void load();
  }, 0);
}

async function load() {
  const who = shopper;
  const ids = [...wanted.keys()].filter((id) => !asked.has(id));
  if (!who || ids.length === 0) return;
  for (const id of ids) asked.add(id);
  for (let i = 0; i < ids.length; i += BATCH) {
    const query = new URLSearchParams({ products: ids.slice(i, i + BATCH).join(","), ...who });
    try {
      const res = await fetch(`/api/own-prices?${query}`);
      if (!res.ok || shopper !== who) return;
      const found = (await res.json()) as OwnPrice[];
      if (shopper !== who || found.length === 0) continue;
      for (const { productId, price } of found) prices.set(productId, price);
      changed();
    } catch {
      // The public price stays; the cart shows the right one.
      return;
    }
  }
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The shopper's own price of a product or variation, or `price` when they pay the public one. */
export function useOwnPrices(productIds: number[]): (productId: number, price: Price) => Price {
  useSyncExternalStore(subscribe, () => version, () => 0);
  const key = productIds.join(",");
  useEffect(() => {
    const ids = key.split(",").map(Number);
    for (const id of ids) wanted.set(id, (wanted.get(id) ?? 0) + 1);
    if (shopper) schedule();
    return () => {
      for (const id of ids) {
        const left = (wanted.get(id) ?? 1) - 1;
        if (left > 0) wanted.set(id, left);
        else wanted.delete(id);
      }
    };
  }, [key]);
  return (productId, price) => prices.get(productId) ?? price;
}
