/**
 * Standard widget zones (WidgetZoneKeys in the .NET code). Admins place widgets in them under "Widget" in the back
 * office; this storefront renders every standard zone.
 */
export const ZONE = {
  featured: "home-featured",
  main: "home-main",
  afterMain: "home-after-main",
  categoryTop: "category-top",
  categoryBottom: "category-bottom",
  productAfterDetails: "product-after-details",
  cartTop: "cart-top",
  cartBottom: "cart-bottom",
  checkoutTop: "checkout-top",
  checkoutSidebar: "checkout-sidebar",
  checkoutSuccess: "checkout-success",
  footerTop: "footer-top",
} as const;

export type ZoneKey = (typeof ZONE)[keyof typeof ZONE];
