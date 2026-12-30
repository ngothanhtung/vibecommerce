import type { Metadata } from "next";

/** Pages of one shopper: nothing for search engines. */
export const metadata: Metadata = { robots: { index: false } };

export default function ShopperLayout({ children }: { children: React.ReactNode }) {
  return children;
}
