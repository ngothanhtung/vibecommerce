import type { Translate } from "@/lib/i18n";

/** OrderStatus enum names of the API, with the storefront's labels and colours. */
const STATUS: Record<string, { label: string; tone: string }> = {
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

export function OrderStatus({ status, t }: { status: string; t: Translate }) {
  const s = STATUS[status];
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${s?.tone ?? "bg-stone-100 text-stone-600"}`}>{s ? t(s.label) : status}</span>;
}
