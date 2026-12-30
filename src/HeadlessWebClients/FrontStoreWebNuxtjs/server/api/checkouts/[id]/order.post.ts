import type { DeliveryRequest, OrderPayment } from "#shared/types/store";

/**
 * Saves the delivery step, then places the order with the chosen payment method. Redirect gateways answer with a URL to
 * send the shopper to; they come back to /checkout/return/{method}. The return address is made here, not by the browser.
 */
export default defineEventHandler(async (event) => {
  requireSameSite(event);
  const id = getRouterParam(event, "id") ?? "";
  if (!/^[\w-]+$/.test(id)) throw createError({ statusCode: 404, message: "Not found" });
  const { delivery, paymentMethod } = await readBody<{ delivery: DeliveryRequest; paymentMethod: string }>(event);

  const saved = await callStore(event, `/checkouts/${id}/delivery`, { method: "PUT", body: delivery });
  if (!saved.ok) {
    setResponseStatus(event, saved.status);
    return problemOf(saved);
  }
  const site = siteOrigin(event) + event.context.vibe.locale!.prefix;
  const placed = await callStore(event, `/checkouts/${id}/orders`, {
    method: "POST",
    body: { paymentMethod, returnUrl: `${site}/checkout/return/${encodeURIComponent(paymentMethod)}`, cancelUrl: `${site}/checkout/${id}`, data: {} },
  });
  setResponseStatus(event, placed.status);
  return placed.ok ? ((await placed.json()) as OrderPayment) : problemOf(placed);
});
