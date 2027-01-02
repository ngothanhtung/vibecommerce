// Labels (translated with t()) and colours of the statuses the API names.

export type StatusLabel = { label: string; tone: string };

/** OrderStatus enum names. */
export const ORDER_STATUS: Record<string, StatusLabel> = {
  New: { label: "New", tone: "bg-sky-50 text-sky-700" },
  OnHold: { label: "On hold", tone: "bg-amber-50 text-amber-700" },
  PendingPayment: { label: "Pending payment", tone: "bg-amber-50 text-amber-700" },
  PaymentReceived: { label: "Paid", tone: "bg-emerald-50 text-emerald-700" },
  PaymentFailed: { label: "Payment failed", tone: "bg-red-50 text-red-700" },
  Invoiced: { label: "Invoiced", tone: "bg-sky-50 text-sky-700" },
  Shipping: { label: "Delivering", tone: "bg-sky-50 text-sky-700" },
  Shipped: { label: "Shipped", tone: "bg-sky-50 text-sky-700" },
  Complete: { label: "Complete", tone: "bg-emerald-50 text-emerald-700" },
  Canceled: { label: "Canceled", tone: "bg-stone-100 text-stone-600" },
  Refunded: { label: "Refunded", tone: "bg-stone-100 text-stone-600" },
  Closed: { label: "Closed", tone: "bg-stone-100 text-stone-600" },
};

/** ReturnRequestStatus names. */
export const RETURN_STATUS: Record<string, StatusLabel> = {
  Pending: { label: "Pending", tone: "bg-amber-50 text-amber-700" },
  Received: { label: "Received", tone: "bg-sky-50 text-sky-700" },
  ReturnAuthorized: { label: "Return authorized", tone: "bg-sky-50 text-sky-700" },
  ItemsRepaired: { label: "Items repaired", tone: "bg-emerald-50 text-emerald-700" },
  ItemsRefunded: { label: "Refunded", tone: "bg-emerald-50 text-emerald-700" },
  RequestRejected: { label: "Request rejected", tone: "bg-red-50 text-red-700" },
  Cancelled: { label: "Canceled", tone: "bg-stone-100 text-stone-600" },
};

/** ShipmentStatus numbers. */
export const SHIPMENT_STATUS: Record<string, StatusLabel> = {
  10: { label: "Waiting for pickup", tone: "bg-amber-50 text-amber-700" },
  20: { label: "Picking up", tone: "bg-sky-50 text-sky-700" },
  30: { label: "In transit", tone: "bg-sky-50 text-sky-700" },
  40: { label: "Delivering", tone: "bg-sky-50 text-sky-700" },
  50: { label: "Delivered", tone: "bg-emerald-50 text-emerald-700" },
  60: { label: "Delivery failed", tone: "bg-red-50 text-red-700" },
  70: { label: "Returning to the shop", tone: "bg-amber-50 text-amber-700" },
  80: { label: "Returned to the shop", tone: "bg-stone-100 text-stone-600" },
  90: { label: "Canceled", tone: "bg-stone-100 text-stone-600" },
  95: { label: "Delivery problem", tone: "bg-red-50 text-red-700" },
};
