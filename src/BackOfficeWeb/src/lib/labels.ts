import { t } from "@/lib/i18n"
import type { StatusTone } from "@/components/status"
/** Payment methods without a gateway of their own: cash register sales and cash on delivery. */
export const PAYMENT_METHOD_LABEL: Record<string, string> = {
  PosCash: t("Cash at the counter"),
  PosVietQr: t("VietQR at the counter"),
  CashOnDelivery: t("Cash on delivery"),
}

export const paymentMethodLabel = (method: string | null | undefined) => (method ? (PAYMENT_METHOD_LABEL[method] ?? method) : "")

/** Shipping method names the store sets itself ("InStore" = handed over at the counter). */
export const shippingMethodLabel = (method: string | null | undefined) => (method === "InStore" ? t("In store") : (method ?? ""))

/** Order statuses: label and colour of the status dot (components/status.tsx palette). */
export const ORDER_STATUS: Record<string, { label: string; tone: StatusTone }> = {
  New: { label: t("New"), tone: "blue" },
  OnHold: { label: t("On hold"), tone: "amber" },
  PendingPayment: { label: t("Pending payment"), tone: "amber" },
  PaymentReceived: { label: t("Paid"), tone: "green" },
  PaymentFailed: { label: t("Payment failed"), tone: "red" },
  Invoiced: { label: t("Invoiced"), tone: "blue" },
  Shipping: { label: t("Delivering"), tone: "blue" },
  Shipped: { label: t("Sent to carrier"), tone: "blue" },
  Complete: { label: t("Complete"), tone: "green" },
  Canceled: { label: t("Canceled"), tone: "grey" },
  Refunded: { label: t("Refunded"), tone: "grey" },
  Closed: { label: t("Closed"), tone: "grey" },
}

export const REVIEW_STATUS: Record<string, { id: number; label: string; tone: StatusTone }> = {
  Pending: { id: 1, label: t("Pending approval"), tone: "amber" },
  Approved: { id: 5, label: t("Approved"), tone: "green" },
  NotApproved: { id: 8, label: t("Reject"), tone: "red" },
}

/** Descriptions of the seeded roles (their stored description is an English note for developers). */
export const ROLE_DESCRIPTION: Record<string, string> = {
  admin: t("Full access to the back office."),
}

export const ROLE_LABEL: Record<string, string> = {
  admin: t("Administrator"),
  customer: t("Customers"),
  guest: t("Guest"),
  vendor: t("Sellers"),
  shipper: t("Shippers"),
}

/** Return request statuses (ReturnRequestStatus): label and colour of the status dot. */
export const RETURN_STATUS: Record<string, { label: string; tone: StatusTone }> = {
  Pending: { label: t("Pending"), tone: "amber" },
  Received: { label: t("Return received"), tone: "blue" },
  ReturnAuthorized: { label: t("Return authorized"), tone: "blue" },
  ItemsRepaired: { label: t("Items repaired"), tone: "green" },
  ItemsRefunded: { label: t("Refunded"), tone: "green" },
  RequestRejected: { label: t("Reject"), tone: "red" },
  Cancelled: { label: t("Canceled"), tone: "grey" },
}

/** Shipment status (ShipmentStatus on the server). */
export const SHIPMENT_STATUS: Record<number, { label: string; tone: StatusTone }> = {
  10: { label: t("Waiting for pickup"), tone: "amber" },
  20: { label: t("Picking up"), tone: "blue" },
  30: { label: t("In transit"), tone: "blue" },
  40: { label: t("Delivering"), tone: "blue" },
  50: { label: t("Delivered"), tone: "green" },
  60: { label: t("Delivery failed"), tone: "red" },
  70: { label: t("Returning"), tone: "amber" },
  80: { label: t("Returned"), tone: "grey" },
  90: { label: t("Canceled"), tone: "grey" },
  95: { label: t("Problem"), tone: "red" },
}

/** Carrier names (ids of the server's carriers). */
export const CARRIER_LABEL: Record<string, string> = {
  Manual: t("Own delivery / manual"),
  GHN: "Giao Hàng Nhanh (GHN)",
  GrabExpress: "GrabExpress",
}
