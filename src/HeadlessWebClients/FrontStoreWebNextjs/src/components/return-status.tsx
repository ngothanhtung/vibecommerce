import type { Translate } from "@/lib/i18n";

/** ReturnRequestStatus names of the API, with the storefront's labels and colours. */
const STATUS: Record<string, { label: string; tone: string }> = {
  Pending: { label: "Pending", tone: "bg-amber-50 text-amber-700" },
  Received: { label: "Received", tone: "bg-sky-50 text-sky-700" },
  ReturnAuthorized: { label: "Return authorized", tone: "bg-sky-50 text-sky-700" },
  ItemsRepaired: { label: "Items repaired", tone: "bg-emerald-50 text-emerald-700" },
  ItemsRefunded: { label: "Refunded", tone: "bg-emerald-50 text-emerald-700" },
  RequestRejected: { label: "Request rejected", tone: "bg-red-50 text-red-700" },
  Cancelled: { label: "Canceled", tone: "bg-stone-100 text-stone-600" },
};

export function ReturnStatus({ status, t }: { status: string; t: Translate }) {
  const s = STATUS[status];
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${s?.tone ?? "bg-stone-100 text-stone-600"}`}>{s ? t(s.label) : status}</span>;
}
