"use client";

import { useOwnPrices } from "@/lib/own-prices";
import type { Price } from "@/lib/types";

export function PriceTag({ price, callForPricing, callLabel, size = "md" }: { price: Price; callForPricing?: boolean; callLabel: string; size?: "md" | "lg" }) {
  if (callForPricing) {
    return <span className="font-medium text-brand">{callLabel}</span>;
  }
  return (
    <span className="flex flex-wrap items-baseline gap-x-2">
      <span className={size === "lg" ? "text-2xl font-semibold" : "font-semibold"}>{price.priceText}</span>
      {price.oldPriceText && <span className="text-sm text-muted line-through">{price.oldPriceText}</span>}
    </span>
  );
}

type CardPrice = { productId: number; price: Price };

/** Price on a product card: the public one of the shared page, then the shopper's own. */
export function CardPriceTag({ productId, price, callForPricing, callLabel }: CardPrice & { callForPricing?: boolean; callLabel: string }) {
  const own = useOwnPrices([productId]);
  return <PriceTag price={own(productId, price)} callForPricing={callForPricing} callLabel={callLabel} />;
}

export function CardSavingBadge({ productId, price }: CardPrice) {
  const own = useOwnPrices([productId]);
  const { percentOfSaving } = own(productId, price);
  return percentOfSaving > 0 ? (
    <span className="absolute left-3 top-3 rounded-full bg-accent px-2.5 py-1 text-xs font-semibold text-white">-{percentOfSaving}%</span>
  ) : null;
}
