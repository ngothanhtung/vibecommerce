"use client";

import { useEffect } from "react";
import { setShopper } from "@/lib/own-prices";

/** Rendered for a signed-in shopper: product prices on the page become their own. */
export function OwnPrices({ culture, currency }: { culture: string; currency: string }) {
  useEffect(() => {
    setShopper({ culture, currency });
    return () => setShopper(null);
  }, [culture, currency]);
  return null;
}
