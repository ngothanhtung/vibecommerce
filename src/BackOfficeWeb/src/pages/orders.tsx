import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { OrderStockSection } from "@/pages/stock/order-stock"
import { OrderRefundList, useOrderRefunds } from "@/pages/order-refunds"
import {
  CopyIcon,
  DownloadIcon,
  ImageIcon,
  PencilIcon,
  PlusIcon,
  PrinterIcon,
  RefreshCwIcon,
  Undo2Icon,
  MapPinIcon,
  TriangleAlertIcon,
  TruckIcon,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { toast } from "sonner";
import { api, download, fetchGrid } from "@/lib/api";
import { formatDate, formatDateTime, timeAgo, useMoney } from "@/lib/format";
import { CARRIER_LABEL, ORDER_STATUS, SHIPMENT_STATUS, paymentMethodLabel, shippingMethodLabel } from "@/lib/labels";
import { COMMISSION_STATUS } from "@/lib/affiliates";
import { DataTable, SelectionBar, formatSort, parseSort, useRowSelection } from "@/components/data-table";
import {
  EmptyState,
  ErrorState,
  Field,
  PageHeader,
  SelectInput,
} from "@/components/common";
import { FilterBar, SearchInput } from "@/components/data-filter";
import { useUrlFilters, type FilterDef } from "@/lib/filters";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  DialogForm,
  DialogLoading,
  DialogView,
  useRouteDialog,
} from "@/components/form-dialog";
import {
  DetailBody,
  DetailList,
  DetailRow,
  DetailSection,
} from "@/components/detail-section";
import { StatusChip, StatusDot, type StatusTone } from "@/components/status";
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { usePageSize } from "@/lib/ui-store";
import { OrderReturnRequests } from "@/pages/returns";
import { OrderGiftCards, type OrderPurchasedGiftCard } from "@/pages/gift-cards";
import { locale, t } from "@/lib/i18n";
import { Can, useCan } from "@/lib/session"

type OrderRow = {
  id: number;
  customerName: string | null;
  customerEmail: string | null;
  orderTotal: number;
  orderStatus: string;
  paymentMethod: string | null;
  paidAmount: number;
  refundedAmount: number;
  orderedQuantity: number;
  shippedQuantity: number;
  shipTo: string | null;
  /** Sold at a cash register. */
  isPos: boolean;
  createdOn: string;
};
type Status = { id: number; name: string };

/** Payment state shown next to the order status (Medusa's "Payment" column). */
export function paymentState(o: {
  orderStatus: string;
  paymentMethod: string | null;
  paid: number;
  total: number;
  refunded?: number;
}): [StatusTone, string] {
  if (["Canceled", "Refunded", "Closed"].includes(o.orderStatus))
    return ["grey", ORDER_STATUS[o.orderStatus]?.label ?? o.orderStatus];
  // Cash collected on delivery has no payment row: the order's total is what was paid.
  if (o.refunded)
    return o.refunded >= (o.paid || o.total)
      ? ["grey", t("Refunded")]
      : ["amber", t("Partly refunded")];
  if (o.paid >= o.total && o.total > 0) return ["green", t("Paid")];
  if (o.orderStatus === "PaymentFailed") return ["red", t("Payment failed")];
  if (o.orderStatus === "OnHold") return ["amber", ORDER_STATUS.OnHold.label];
  if (o.paid > 0) return ["amber", t("Partially paid")];
  if (o.paymentMethod === "CashOnDelivery")
    return ["amber", t("Collect on delivery")];
  return ["amber", t("Not paid")];
}

/** Fulfillment state from ordered and shipped quantities (Medusa's "Fulfillment" column). */
export function fulfillmentState(
  ordered: number,
  shipped: number,
  orderStatus?: string,
  isPos?: boolean,
): [StatusTone, string] {
  if (orderStatus && ["Canceled", "Refunded", "Closed"].includes(orderStatus))
    return ["grey", t("Not shipped")];
  // Goods sold at the counter leave with the customer once paid; until then they are held at the register's warehouse.
  if (isPos)
    return orderStatus === "PendingPayment" ? ["amber", t("Held at the counter")] : ["green", t("Handed over in store")];
  if (shipped <= 0) return ["red", t("Not fulfilled")];
  if (shipped < ordered) return ["amber", t("Partially fulfilled")];
  return ["green", t("Fulfilled")];
}

function useStatuses() {
  return useQuery({
    queryKey: ["order-statuses"],
    queryFn: () => api<Status[]>("/api/orders/order-status"),
    staleTime: Infinity,
  });
}

/** Filters of the order list (server-side, see OrderGridFilter); the CSV exports use the same ones. */
function orderFilters(money: (value: number) => string): FilterDef[] {
  return [
    {
      key: "status",
      field: "Statuses",
      label: t("Status"),
      type: "multi",
      numeric: true,
      load: async () =>
        (await api<Status[]>("/api/orders/order-status")).map((s) => ({
          value: String(s.id),
          label: ORDER_STATUS[s.name]?.label ?? s.name,
        })),
    },
    {
      key: "channel",
      field: "Channels",
      label: t("Sales channel"),
      type: "multi",
      options: [
        { value: "online", label: t("Online") },
        { value: "pos", label: t("In store") },
      ],
    },
    { key: "created", field: "Created", label: t("Order date"), type: "date" },
    {
      key: "total",
      field: "Total",
      label: t("Total amount"),
      type: "range",
      format: money,
    },
    {
      key: "payment",
      field: "PaymentMethods",
      label: t("Payment"),
      type: "multi",
      load: async () =>
        (await api<string[]>("/api/orders/payment-methods")).map((m) => ({
          value: m,
          label: paymentMethodLabel(m),
        })),
    },
  ];
}

export function OrderListPage() {
  const money = useMoney();
  const [params, setParams] = useSearchParams();
  const page = Number(params.get("page") ?? 1);
  const customer = params.get("q") ?? "";
  const sort = parseSort(params.get("sort"), {
    predicate: "CreatedOn",
    reverse: true,
  });
  const filterDefs = useMemo(() => orderFilters(money), [money]);
  const filters = useUrlFilters(filterDefs);
  const search = { Search: customer || undefined, ...filters.search };

  const pageSize = usePageSize();
  const selection = useRowSelection<OrderRow>(search, (o) => `#${o.id}`);
  const selectedIds = [...selection.selected.keys()];

  const query = useQuery({
    queryKey: ["orders", page, pageSize, search, sort],
    queryFn: () =>
      fetchGrid<OrderRow>("/api/orders/grid", { page, pageSize, search, sort }),
    placeholderData: keepPreviousData,
  });

  const update = (next: Record<string, string | number | undefined>) => {
    const merged = new URLSearchParams(params);
    for (const [key, value] of Object.entries(next)) {
      if (
        value === undefined ||
        value === "" ||
        (key === "page" && value === 1)
      )
        merged.delete(key);
      else merged.set(key, String(value));
    }
    setParams(merged);
  };

  const filtered = customer !== "" || Object.keys(filters.values).length > 0;
  const [exporting, setExporting] = useState(false);
  const exportCsv = async (path: string, name: string, filter: Record<string, unknown> = search) => {
    setExporting(true);
    try {
      // Same filters as the list, or only the rows picked in it.
      const predicateObject = Object.fromEntries(
        Object.entries(filter).filter(([, v]) => v !== undefined),
      );
      await download(
        path,
        {
          pagination: { start: 0, number: 100000 },
          search: { predicateObject },
          sort: { predicate: "CreatedOn", reverse: true },
        },
        name,
      );
      toast.success(t("CSV file downloaded"));
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : t("Could not export the file."),
      );
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <PageHeader
        title={t("Orders")}
        description={t("Track orders and update their status.")}
        actions={
          <>
            <Button
              variant="outline"
              disabled={exporting}
              onClick={() => exportCsv("/api/orders/export", "don-hang.csv")}
            >
              <DownloadIcon aria-hidden /> {t("Export orders (CSV)")}
            </Button>
            <Button
              variant="outline"
              disabled={exporting}
              onClick={() =>
                exportCsv("/api/orders/lines-export", "dong-san-pham.csv")
              }
            >
              <DownloadIcon aria-hidden /> {t("Export order lines")}
            </Button>
            <Can permission="orders.manage"><Button render={<Link to="/orders/new" />}>
              <PlusIcon aria-hidden /> {t("Create order")}
            </Button></Can>
          </>
        }
      />
      <div className="mb-4">
        <FilterBar defs={filterDefs} filters={filters}>
          <SearchInput
            label={t("Search by order number, name, phone, email or tracking number")}
            placeholder={t("Order no., name, phone, email…")}
            value={customer}
            onChange={(q) => update({ q, page: 1 })}
          />
        </FilterBar>
      </div>
      {query.error ? (
        <ErrorState error={query.error} />
      ) : (
        <DataTable
          caption={t("Order list")}
          rows={query.data?.items}
          isLoading={query.isLoading}
          getRowKey={(o) => o.id}
          page={page}
          pageCount={query.data?.numberOfPages ?? 1}
          total={query.data?.totalRecord}
          onPageChange={(next) => update({ page: next })}
          sort={sort}
          onSortChange={(next) => update({ sort: formatSort(next), page: 1 })}
          selection={selection}
          empty={
            <EmptyState
              title={
                filtered
                  ? t("No orders match the filters")
                  : t("No orders yet")
              }
              description={
                filtered
                  ? t("Try another status or clear the filter.")
                  : t("Orders placed in the store will appear here.")
              }
              action={
                filtered ? (
                  <Button
                    variant="outline"
                    onClick={() => setParams(new URLSearchParams())}
                  >
                    {t("Clear filters")}
                  </Button>
                ) : undefined
              }
            />
          }
          rowHref={(o) => `/orders/${o.id}`}
          columns={[
            {
              key: "id",
              sortKey: "Id",
              header: t("Orders"),
              cell: (o) => (
                <span className="flex items-center gap-2">
                  <Link
                    className="font-medium hover:underline"
                    to={`/orders/${o.id}`}
                  >
                    #{o.id}
                  </Link>
                  {o.isPos ? <Badge variant="secondary">{t("In store")}</Badge> : null}
                </span>
              ),
            },
            {
              key: "created",
              sortKey: "CreatedOn",
              header: t("Order date"),
              cell: (o) => (
                <span title={formatDateTime(o.createdOn)}>
                  {formatDate(o.createdOn)}
                </span>
              ),
            },
            {
              key: "customer",
              sortKey: "Customer.FullName",
              header: t("Customers"),
              cell: (o) => o.customerName || o.customerEmail,
            },
            {
              key: "shipTo",
              header: t("Ship to"),
              className: "text-muted-foreground",
              cell: (o) => (o.isPos ? t("In store") : o.shipTo),
            },
            {
              key: "payment",
              header: t("Payment"),
              cell: (o) => {
                const [tone, label] = paymentState({
                  orderStatus: o.orderStatus,
                  paymentMethod: o.paymentMethod,
                  paid: o.paidAmount,
                  total: o.orderTotal,
                  refunded: o.refundedAmount,
                });
                return <StatusDot tone={tone}>{label}</StatusDot>;
              },
            },
            {
              key: "fulfillment",
              header: t("Fulfillment"),
              cell: (o) => {
                const [tone, label] = fulfillmentState(
                  o.orderedQuantity,
                  o.shippedQuantity,
                  o.orderStatus,
                  o.isPos,
                );
                return <StatusDot tone={tone}>{label}</StatusDot>;
              },
            },
            {
              key: "total",
              sortKey: "OrderTotal",
              header: t("Total amount"),
              className: "text-right tabular-nums",
              cell: (o) => money(o.orderTotal),
            },
          ]}
        />
      )}
      <SelectionBar selection={selection}>
        {selectedIds.length <= MAX_INVOICES ? (
          <Button variant="outline" size="sm" render={<a href={`/api/invoices/print?ids=${selectedIds.join(",")}`} target="_blank" rel="noreferrer" />}>
            <PrinterIcon aria-hidden /> {t("Print invoice")}
          </Button>
        ) : (
          <span className="text-muted-foreground">{t("At most {0} invoices at a time", [MAX_INVOICES])}</span>
        )}
        <Button variant="outline" size="sm" disabled={exporting} onClick={() => exportCsv("/api/orders/export", "don-hang.csv", { Ids: selectedIds })}>
          <DownloadIcon aria-hidden /> {t("Export orders (CSV)")}
        </Button>
        <Button variant="outline" size="sm" disabled={exporting} onClick={() => exportCsv("/api/orders/lines-export", "dong-san-pham.csv", { Ids: selectedIds })}>
          <DownloadIcon aria-hidden /> {t("Export order lines")}
        </Button>
      </SelectionBar>
    </>
  );
}

/** As many invoices as one PDF may hold (OrderAdminService.RenderInvoices). */
const MAX_INVOICES = 50;

type OrderItem = {
  id: number;
  productId: number;
  productName: string;
  productImage: string | null;
  productPrice: number;
  quantity: number;
  shippedQuantity: number;
  discountAmount: number;
  taxAmount: number;
  total: number;
  rowTotal: number;
  variationOptions: { optionName: string; value: string }[];
  /** Recipient of a gift card line. */
  giftCard: { recipientName: string | null; recipientEmail: string | null } | null;
};

type OrderAddress = {
  contactName: string | null;
  phone: string | null;
  addressLine1: string | null;
  districtName: string | null;
  stateOrProvinceName: string | null;
  cityName: string | null;
  zipCode: string | null;
  countryName: string | null;
};

type OrderDetail = {
  id: number;
  createdOn: string;
  orderStatus: number;
  orderStatusString: string;
  customerId: number;
  customerName: string;
  customerEmail: string;
  customerPhone: string | null;
  /** Affiliate who referred the customer (nopCommerce affiliates). */
  affiliateId: number | null;
  affiliateName: string | null;
  /** Commission of the affiliate on this order (admins only). */
  affiliateCommissionAmount: number | null;
  /** AffiliateCommissionStatus value. */
  affiliateCommissionStatus: number | null;
  couponCode: string | null;
  shippingMethod: string | null;
  paymentMethod: string | null;
  /** Sold at a cash register: the "Point of sale" section shows where and by whom. */
  isPos: boolean;
  orderNote: string | null;
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  shippingAmount: number;
  paymentFeeAmount: number;
  /** Restaurant bill of a cash register, inside the total. */
  serviceChargeAmount: number;
  orderTotal: number;
  /** The currency the shopper saw prices in, when it was not the store's, and the total in it at that day's rate. */
  viewedCurrencyCode: string | null;
  viewedTotalString: string | null;
  redeemedRewardPoints: number;
  redeemedRewardPointsAmount: number;
  earnedRewardPoints: number;
  /** Set while the earned points are not usable yet. */
  earnedRewardPointsActivatedOn: string | null;
  earnedRewardPointsReversed: boolean;
  redeemedRewardPointsReturned: boolean;
  giftCardAmount: number;
  usedGiftCards: { giftCardId: number; code: string; amount: number; returned: boolean }[];
  purchasedGiftCards: OrderPurchasedGiftCard[];
  shippingAddress: OrderAddress | null;
  billingAddress: OrderAddress | null;
  orderItems: OrderItem[];
  isMasterOrder: boolean;
  subOrderIds: number[] | null;
};

type History = {
  oldStatus: string;
  newStatus: string;
  createdByFullName: string;
  createdOn: string;
  note: string | null;
};
type Shipment = {
  id: number;
  trackingNumber: string | null;
  warehouseName: string;
  createdOn: string;
  carrierId: string;
  serviceName: string | null;
  status: number;
  deliveredOn: string | null;
};
type Payment = {
  id: number;
  amount: number;
  gatewayTransactionId: string | null;
  status: string;
  createdOn: string;
};

const PAYMENT_STATUS: Record<string, string> = {
  Succeeded: t("Succeeded"),
  Failed: t("Failed"),
  Pending: t("Processing"),
};

const PAYMENT_STATUSES = ["PendingPayment", "PaymentReceived", "PaymentFailed"];

function CopyButton({ value, label }: { value: string; label: string }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      onClick={() =>
        navigator.clipboard
          .writeText(value)
          .then(() => toast.success(t("Copied")))
      }
    >
      <CopyIcon />
    </Button>
  );
}

const addressLines = (a: OrderAddress | null) =>
  a
    ? ([
        a.contactName,
        a.addressLine1,
        [a.districtName, a.cityName].filter(Boolean).join(", "),
        [a.stateOrProvinceName, a.zipCode].filter(Boolean).join(" "),
        a.countryName,
      ].filter((x) => x && String(x).trim()) as string[])
    : [];

const sameAddress = (a: OrderAddress | null, b: OrderAddress | null) =>
  JSON.stringify(addressLines(a)) === JSON.stringify(addressLines(b)) &&
  (a?.phone ?? "") === (b?.phone ?? "");

function useOrderData(id: string | undefined) {
  const order = useQuery({
    queryKey: ["order", id],
    queryFn: () => api<OrderDetail>(`/api/orders/${id}`),
  });
  const history = useQuery({
    queryKey: ["order", id, "history"],
    queryFn: () => api<History[]>(`/api/orders/${id}/history`),
  });
  const payments = useQuery({
    queryKey: ["order", id, "payments"],
    queryFn: () => api<Payment[]>(`/api/orders/${id}/payments`),
  });
  const shipments = useQuery({
    queryKey: ["order", id, "shipments"],
    queryFn: () => api<Shipment[]>(`/api/orders/${id}/shipments`),
  });
  return { order, history, payments, shipments };
}

/**
 * Order detail in the layout of the Medusa admin: header card (number, date, status chips, "…" actions),
 * Summary, Payments and Fulfillment cards on the left; Customer and Activity on the right.
 */
export function OrderDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const money = useMoney();
  const { order, history, payments, shipments } = useOrderData(id);
  const refunds = useOrderRefunds(id);
  const canRefund = useCan()("orders.refund") && !!refunds.data?.refundableAmount;
  const canManage = useCan()("orders.manage");

  if (!order.data)
    return <DialogLoading title={t("Orders")} error={order.error} />;
  const o = order.data;

  const paid = (payments.data ?? [])
    .filter((p) => p.status === "Succeeded")
    .reduce((sum, p) => sum + p.amount, 0);
  const refunded = refunds.data?.refundedAmount ?? 0;
  const outstanding = Math.max(o.orderTotal - paid, 0);
  const canceled = ["Canceled", "Refunded", "Closed"].includes(
    o.orderStatusString,
  );
  const cashOnDelivery = o.paymentMethod === "CashOnDelivery";
  const payment = paymentState({
    orderStatus: o.orderStatusString,
    paymentMethod: o.paymentMethod,
    paid,
    total: o.orderTotal,
    refunded,
  });

  const ordered = o.orderItems.reduce((sum, i) => sum + i.quantity, 0);
  const shipped = o.orderItems.reduce(
    (sum, i) => sum + Math.min(i.shippedQuantity, i.quantity),
    0,
  );
  const fulfillment = fulfillmentState(ordered, shipped, o.orderStatusString, o.isPos);
  // Goods sold at the counter are not shipped.
  const unshipped = o.isPos ? [] : o.orderItems.filter((i) => i.shippedQuantity < i.quantity);

  const activity = [
    // After an edit the total is no longer the one it was placed with; the edit's own line tells both.
    { at: o.createdOn, title: t("Order placed"), detail: (history.data ?? []).some((h) => h.oldStatus === h.newStatus) ? "" : money(o.orderTotal) },
    ...(history.data ?? []).map((h) => ({
      at: h.createdOn,
      // The same status twice = something else of the order changed; the note says what.
      title: h.oldStatus && h.oldStatus === h.newStatus
        ? t("Order edited")
        : h.oldStatus
        ? t("{0} → {1}", [
            ORDER_STATUS[h.oldStatus]?.label ?? h.oldStatus,
            ORDER_STATUS[h.newStatus]?.label ?? h.newStatus,
          ])
        : t("Status: {0}", [
            ORDER_STATUS[h.newStatus]?.label ?? h.newStatus,
          ]),
      detail: [h.createdByFullName, h.note].filter(Boolean).join(" · "),
    })),
    ...(payments.data ?? []).map((p) => ({
      at: p.createdOn,
      title:
        p.status === "Succeeded"
          ? t("Payment received")
          : p.status === "Failed"
            ? t("Payment failed")
            : t("Payment pending"),
      detail: money(p.amount),
    })),
    ...(refunds.data?.refunds ?? []).map((r) => ({
      at: r.completedOn ?? r.createdOn,
      title:
        r.status === 20
          ? t("Refunded")
          : r.status === 30
            ? t("Refund failed")
            : t("Awaiting refund result"),
      detail: [money(r.amount), r.createdByName].filter(Boolean).join(" · "),
    })),
    ...(shipments.data ?? []).map((s) => ({
      at: s.createdOn,
      title: t("Shipment #{0} created", [s.id]),
      detail: [CARRIER_LABEL[s.carrierId] ?? s.carrierId, s.warehouseName, s.trackingNumber].filter(Boolean).join(" · "),
    })),
    ...(shipments.data ?? [])
      .filter((s) => s.deliveredOn)
      .map((s) => ({
        at: s.deliveredOn as string,
        title: t("Shipment #{0} delivered", [s.id]),
        detail: s.trackingNumber ?? "",
      })),
  ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());

  const totals: [string, number, string?][] = [
    [t("Subtotal"), o.subtotal],
    [
      o.shippingMethod
        ? t("Shipping ({0})", [shippingMethodLabel(o.shippingMethod)])
        : t("Shipping"),
      o.shippingAmount,
    ],
    ...(o.taxAmount ? ([[t("Tax"), o.taxAmount]] as [string, number][]) : []),
    ...(o.paymentFeeAmount
      ? ([[t("Payment fee"), o.paymentFeeAmount]] as [string, number][])
      : []),
    ...(o.serviceChargeAmount
      ? ([[t("Service charge"), o.serviceChargeAmount]] as [string, number][])
      : []),
    ...(o.discountAmount
      ? ([
          [
            o.couponCode ? t("Discount ({0})", [o.couponCode]) : t("Discount"),
            -o.discountAmount,
          ],
        ] as [string, number][])
      : []),
    ...(o.redeemedRewardPoints
      ? ([
          [
            t("Reward points ({0} points)", [o.redeemedRewardPoints.toLocaleString(locale)]),
            -o.redeemedRewardPointsAmount,
          ],
        ] as [string, number][])
      : []),
    ...(o.giftCardAmount
      ? ([
          [
            t("Gift cards ({0})", [o.usedGiftCards.map((g) => g.code).join(", ")]),
            -o.giftCardAmount,
          ],
        ] as [string, number][])
      : []),
  ];

  return (
    <DialogView
      title={t("Order details")}
      actions={
        <>
          <Button
            variant="outline"
            render={
              <a
                href={`/api/invoices/print/${o.id}`}
                target="_blank"
                rel="noreferrer"
              />
            }
          >
            <PrinterIcon aria-hidden /> {t("Print invoice")}
          </Button>
          {canRefund ? (
            <Button variant="outline" onClick={() => navigate("refund")}>
              <Undo2Icon aria-hidden /> {t("Refund")}
            </Button>
          ) : null}
          <Button variant="outline" onClick={() => navigate("status")}>
            <RefreshCwIcon aria-hidden /> {t("Update status")}
          </Button>
        </>
      }
    >
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] 2xl:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="grid min-w-0 content-start gap-4">
          <DetailSection
            title={
              <span className="flex items-center gap-1 text-lg">
                #{o.id}
                <CopyButton value={String(o.id)} label={t("Copy order number")} />
              </span>
            }
            description={t("Ordered at {0}", [formatDateTime(o.createdOn)])}
            actions={
              <span className="flex flex-wrap items-center justify-end gap-1.5">
                {/* Payment-only statuses are already told by the payment chip. */}
                {canceled || !PAYMENT_STATUSES.includes(o.orderStatusString) ? (
                  <StatusChip
                    tone={ORDER_STATUS[o.orderStatusString]?.tone ?? "grey"}
                  >
                    {ORDER_STATUS[o.orderStatusString]?.label ??
                      o.orderStatusString}
                  </StatusChip>
                ) : null}
                {!canceled ? (
                  <StatusChip tone={payment[0]}>{payment[1]}</StatusChip>
                ) : null}
                {!canceled ? (
                  <StatusChip tone={fulfillment[0]}>
                    {fulfillment[1]}
                  </StatusChip>
                ) : null}
              </span>
            }
            menu={
              <>
                <DropdownMenuItem onClick={() => navigate("status")}>
                  <RefreshCwIcon aria-hidden /> {t("Update status")}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate("ship")}>
                  <TruckIcon aria-hidden /> {t("Create shipment")}
                </DropdownMenuItem>
                {canRefund ? (
                  <DropdownMenuItem onClick={() => navigate("refund")}>
                    <Undo2Icon aria-hidden /> {t("Refund")}
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  render={
                    <a
                      href={`/api/invoices/print/${o.id}`}
                      target="_blank"
                      rel="noreferrer"
                    />
                  }
                >
                  <PrinterIcon aria-hidden /> {t("Print invoice")}
                </DropdownMenuItem>
              </>
            }
          />

          <DetailSection
            title={t("Summary")}
            menu={
              canManage && !o.isPos && !canceled ? (
                <DropdownMenuItem onClick={() => navigate("items")}>
                  <PencilIcon aria-hidden /> {t("Edit items")}
                </DropdownMenuItem>
              ) : undefined
            }
          >
            <Table aria-label={t("Order items")}>
              <TableBody>
                {o.orderItems.map((item) => (
                  <TableRow key={item.id} className="hover:bg-transparent">
                    <TableCell className="w-14 pl-4">
                      <span className="grid size-10 place-items-center overflow-hidden rounded-md border bg-muted/40">
                        {item.productImage ? (
                          <img
                            src={item.productImage}
                            alt=""
                            className="size-full object-cover"
                          />
                        ) : (
                          <ImageIcon
                            className="size-4 text-muted-foreground"
                            aria-hidden
                          />
                        )}
                      </span>
                    </TableCell>
                    <TableCell className="whitespace-normal">
                      <Link
                        to={`/products/${item.productId}`}
                        className="font-medium hover:underline"
                      >
                        {item.productName}
                      </Link>
                      {item.giftCard && (item.giftCard.recipientName || item.giftCard.recipientEmail) ? (
                        <p className="text-muted-foreground">
                          {t("Gift card for {0}", [
                            [item.giftCard.recipientName, item.giftCard.recipientEmail].filter(Boolean).join(" · "),
                          ])}
                        </p>
                      ) : null}
                      {item.variationOptions?.length ? (
                        <p className="text-muted-foreground">
                          {item.variationOptions
                            .map((v) => `${v.optionName}: ${v.value}`)
                            .join(" · ")}
                        </p>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap text-muted-foreground tabular-nums">
                      {money(item.productPrice)} × {item.quantity}
                    </TableCell>
                    <TableCell className="w-36">
{o.isPos ? null : (
                      <StatusChip
                        tone={
                          item.shippedQuantity >= item.quantity
                            ? "green"
                            : item.shippedQuantity > 0
                              ? "amber"
                              : "grey"
                        }
                      >
                        {t("Fulfilled {0}/{1}", [
                          Math.min(item.shippedQuantity, item.quantity),
                          item.quantity,
                        ])}
                      </StatusChip>
                      )}
                    </TableCell>
                    <TableCell className="pr-4 text-right font-medium tabular-nums">
                      {money(item.total)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <dl className="grid gap-2 border-t border-dashed px-4 py-3 text-sm">
              {totals.map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="tabular-nums">
                    {value < 0 ? `−${money(-value)}` : money(value)}
                  </dd>
                </div>
              ))}
              <div className="flex justify-between gap-4 font-medium">
                <dt>{t("Total")}</dt>
                <dd className="tabular-nums">{money(o.orderTotal)}</dd>
              </div>
              {o.viewedTotalString ? (
                <div className="flex justify-between gap-4 text-muted-foreground">
                  <dt>{t("Shopper saw prices in {0}", [o.viewedCurrencyCode])}</dt>
                  <dd className="tabular-nums">≈ {o.viewedTotalString}</dd>
                </div>
              ) : null}
            </dl>
            <dl className="grid gap-2 border-t border-dashed px-4 py-3 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">{t("Paid")}</dt>
                <dd className="tabular-nums">{money(paid)}</dd>
              </div>
              {refunded > 0 ? (
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">{t("Refunded")}</dt>
                  <dd className="tabular-nums">−{money(refunded)}</dd>
                </div>
              ) : null}
              <div className="flex justify-between gap-4 font-medium">
                <dt>{t("Outstanding amount")}</dt>
                <dd className="tabular-nums">
                  {money(canceled ? 0 : outstanding)}
                </dd>
              </div>
            </dl>
            {o.usedGiftCards.some((g) => g.returned) ? (
              <dl className="grid gap-2 border-t border-dashed px-4 py-3 text-sm">
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">{t("Gift cards used")}</dt>
                  <dd>{t("Amount given back to the cards")}</dd>
                </div>
              </dl>
            ) : null}
            {o.earnedRewardPoints || o.redeemedRewardPointsReturned ? (
              <dl className="grid gap-2 border-t border-dashed px-4 py-3 text-sm">
                {o.earnedRewardPoints ? (
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">
                      {t("Reward points earned")}
                    </dt>
                    <dd className="tabular-nums">
                      {o.earnedRewardPointsReversed
                        ? t("{0} points (taken back)", [
                            o.earnedRewardPoints.toLocaleString(locale),
                          ])
                        : o.earnedRewardPointsActivatedOn
                          ? t("{0} points (usable from {1})", [
                              o.earnedRewardPoints.toLocaleString(locale),
                              formatDateTime(o.earnedRewardPointsActivatedOn),
                            ])
                          : t("{0} points", [
                              o.earnedRewardPoints.toLocaleString(locale),
                            ])}
                    </dd>
                  </div>
                ) : null}
                {o.redeemedRewardPointsReturned ? (
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">
                      {t("Reward points used")}
                    </dt>
                    <dd className="tabular-nums">
                      {t("{0} points given back to the customer", [
                        o.redeemedRewardPoints.toLocaleString(locale),
                      ])}
                    </dd>
                  </div>
                ) : null}
              </dl>
            ) : null}
          </DetailSection>

          <DetailSection
            title={t("Payment")}
            actions={
              <StatusChip tone={canceled ? "grey" : payment[0]}>
                {canceled
                  ? ORDER_STATUS[o.orderStatusString]?.label
                  : payment[1]}
              </StatusChip>
            }
          >
            <DetailList>
              <DetailRow label={t("Method")}>
                {paymentMethodLabel(o.paymentMethod)}
              </DetailRow>
            </DetailList>
            {payments.data?.length ? (
              <Table aria-label={t("Payments")}>
                <TableBody>
                  {payments.data.map((p) => (
                    <TableRow key={p.id} className="hover:bg-transparent">
                      <TableCell className="pl-4">
                        <span className="block font-medium">
                          {p.gatewayTransactionId
                            ? `#${p.gatewayTransactionId}`
                            : t("Payment #{0}", [p.id])}
                        </span>
                        <span className="text-muted-foreground">
                          {formatDateTime(p.createdOn)}
                        </span>
                      </TableCell>
                      <TableCell className="sm:w-40">
                        <StatusChip
                          tone={
                            p.status === "Succeeded"
                              ? "green"
                              : p.status === "Failed"
                                ? "red"
                                : "amber"
                          }
                        >
                          {PAYMENT_STATUS[p.status] ?? p.status}
                        </StatusChip>
                      </TableCell>
                      <TableCell className="pr-4 text-right tabular-nums sm:w-32">
                        {money(p.amount)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <DetailBody className="border-t">
                <p className="text-sm text-muted-foreground">
                  {cashOnDelivery
                    ? t(
                        "The customer pays cash on delivery; no payment recorded yet.",
                      )
                    : t("No payments recorded yet.")}
                </p>
              </DetailBody>
            )}
            <OrderRefundList orderId={id!} refunds={refunds.data?.refunds ?? []} />
          </DetailSection>

          <DetailSection
            title={t("Fulfillment")}
            actions={
              <>
                <StatusChip tone={fulfillment[0]}>{fulfillment[1]}</StatusChip>
                {unshipped.length && !canceled ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => navigate("ship")}
                  >
                    <TruckIcon aria-hidden /> {t("Create shipment")}
                  </Button>
                ) : null}
              </>
            }
          >
            <DetailList>
              <DetailRow label={t("Method")}>{shippingMethodLabel(o.shippingMethod)}</DetailRow>
              <DetailRow label={t("Awaiting fulfillment")}>
                {unshipped.length ? (
                  <ul className="grid gap-1">
                    {unshipped.map((i) => (
                      <li key={i.id}>
                        {i.productName}{" "}
                        <span className="text-muted-foreground tabular-nums">
                          × {i.quantity - i.shippedQuantity}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  t("Nothing left to fulfill")
                )}
              </DetailRow>
              <DetailRow label={t("Shipments")}>
                {shipments.data?.length ? (
                  <ul className="grid gap-1">
                    {shipments.data.map((s) => (
                      <li key={s.id} className="flex flex-wrap items-center gap-x-2">
                        <Link
                          to={`/shipments/${s.id}`}
                          className="font-medium text-primary hover:underline"
                        >
                          #{s.id}
                        </Link>
                        <StatusDot tone={SHIPMENT_STATUS[s.status]?.tone ?? "grey"}>
                          {SHIPMENT_STATUS[s.status]?.label ?? s.status}
                        </StatusDot>
                        <span className="text-muted-foreground">
                          {[
                            CARRIER_LABEL[s.carrierId] ?? s.carrierId,
                            s.serviceName,
                            s.trackingNumber,
                            s.warehouseName,
                            formatDateTime(s.createdOn),
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </DetailRow>
            </DetailList>
          </DetailSection>

          {o.isPos ? <OrderPosSale orderId={o.id} /> : null}
          <OrderReturnRequests orderId={o.id} />
          <OrderGiftCards cards={o.purchasedGiftCards} />
          <OrderStockSection orderId={o.id} />

          {o.isMasterOrder && o.subOrderIds?.length ? (
            <DetailSection title={t("Vendor sub-orders")}>
              <DetailBody>
                <div className="flex flex-wrap gap-2 text-sm">
                  {o.subOrderIds.map((sub) => (
                    <Link
                      key={sub}
                      to={`/orders/${sub}`}
                      className="font-medium text-primary hover:underline"
                    >
                      #{sub}
                    </Link>
                  ))}
                </div>
              </DetailBody>
            </DetailSection>
          ) : null}
        </div>

        <div className="grid content-start gap-4">
          <DetailSection
            title={t("Customers")}
            menu={
              canManage && !o.isPos ? (
                <DropdownMenuItem onClick={() => navigate("address")}>
                  <MapPinIcon aria-hidden /> {t("Edit address")}
                </DropdownMenuItem>
              ) : undefined
            }
          >
            <DetailList>
              <DetailRow label={t("Customers")}>
                <Link
                  to={`/customers/${o.customerId}`}
                  className="font-medium hover:underline"
                >
                  {o.customerName}
                </Link>
              </DetailRow>
              {o.affiliateId ? (
                <DetailRow label={t("Referring affiliate")}>
                  <Link to={`/affiliates/${o.affiliateId}`} className="hover:underline">
                    {o.affiliateName}
                  </Link>
                </DetailRow>
              ) : null}
              {o.affiliateId && o.affiliateCommissionAmount !== null && o.affiliateCommissionStatus !== null ? (
                <DetailRow label={t("Affiliate commission")}>
                  <span className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
                    <Link to={`/affiliate-commissions?q=${o.id}`} className="tabular-nums hover:underline">
                      {money(o.affiliateCommissionAmount)}
                    </Link>
                    <StatusDot tone={COMMISSION_STATUS[o.affiliateCommissionStatus]?.tone ?? "grey"}>
                      {COMMISSION_STATUS[o.affiliateCommissionStatus]?.label ?? o.affiliateCommissionStatus}
                    </StatusDot>
                  </span>
                </DetailRow>
              ) : null}
              <DetailRow label={t("Contacts")}>
                <span className="grid min-w-0 gap-1">
                  {/* Accounts made at the counter (and the walk-in customer) may have no email. */}
                  {o.customerEmail ? (
                    <span className="flex min-w-0 items-center justify-between gap-2">
                      <a
                        className="min-w-0 truncate hover:underline"
                        href={`mailto:${o.customerEmail}`}
                        title={o.customerEmail}
                      >
                        {o.customerEmail}
                      </a>
                      <CopyButton
                        value={o.customerEmail}
                        label={t("Copy email")}
                      />
                    </span>
                  ) : !(o.customerPhone || o.shippingAddress?.phone) ? (
                    <span className="text-muted-foreground">—</span>
                  ) : null}
                  {o.customerPhone || o.shippingAddress?.phone ? (
                    <span className="flex items-center justify-between gap-2">
                      <a
                        className="hover:underline"
                        href={`tel:${o.customerPhone ?? o.shippingAddress?.phone}`}
                      >
                        {o.customerPhone ?? o.shippingAddress?.phone}
                      </a>
                      <CopyButton
                        value={(o.customerPhone ?? o.shippingAddress?.phone)!}
                        label={t("Copy phone number")}
                      />
                    </span>
                  ) : null}
                </span>
              </DetailRow>
              <DetailRow label={t("Shipping address")}>
                {o.shippingAddress ? (
                  <span className="flex items-start justify-between gap-2">
                    <span className="grid">
                      {addressLines(o.shippingAddress).map((line) => (
                        <span key={line}>{line}</span>
                      ))}
                      {o.shippingAddress.phone ? (
                        <span className="text-muted-foreground">
                          {o.shippingAddress.phone}
                        </span>
                      ) : null}
                    </span>
                    <CopyButton
                      value={[
                        ...addressLines(o.shippingAddress),
                        o.shippingAddress.phone,
                      ]
                        .filter(Boolean)
                        .join("\n")}
                      label={t("Copy shipping address")}
                    />
                  </span>
                ) : null}
              </DetailRow>
              <DetailRow label={t("Billing address")}>
                {o.billingAddress &&
                !sameAddress(o.billingAddress, o.shippingAddress) ? (
                  <span className="grid">
                    {addressLines(o.billingAddress).map((line) => (
                      <span key={line}>{line}</span>
                    ))}
                  </span>
                ) : (
                  <span className="text-muted-foreground">
                    {t("Same as shipping address")}
                  </span>
                )}
              </DetailRow>
              {o.orderNote ? (
                <DetailRow label={t("Customer note")}>
                  {o.orderNote}
                </DetailRow>
              ) : null}
            </DetailList>
          </DetailSection>

          <DetailSection title={t("Activity")}>
            <DetailBody>
              <ol className="grid">
                {activity.map((event, index) => (
                  <li
                    key={index}
                    className="relative grid grid-cols-[1rem_minmax(0,1fr)_auto] gap-x-3 pb-5 last:pb-0"
                  >
                    {index < activity.length - 1 ? (
                      <span
                        className="absolute top-4 bottom-0 left-[0.4375rem] w-px bg-border"
                        aria-hidden
                      />
                    ) : null}
                    <span
                      className="mt-1 grid size-4 place-items-center rounded-full border bg-background"
                      aria-hidden
                    >
                      <span className="size-1.5 rounded-full bg-muted-foreground" />
                    </span>
                    <span className="min-w-0 text-sm">
                      <span className="block font-medium">{event.title}</span>
                      {event.detail ? (
                        <span className="block text-muted-foreground">
                          {event.detail}
                        </span>
                      ) : null}
                    </span>
                    <time
                      className="text-xs text-muted-foreground"
                      dateTime={event.at}
                      title={formatDateTime(event.at)}
                    >
                      {timeAgo(event.at)}
                    </time>
                  </li>
                ))}
              </ol>
            </DetailBody>
          </DetailSection>
        </div>
      </div>
    </DialogView>
  );
}

/** "Update status": nested dialog over the order detail; the note goes into the order history. */
export function OrderStatusPage() {
  const { id } = useParams();
  const { close } = useRouteDialog();
  const queryClient = useQueryClient();
  const statuses = useStatuses();
  const order = useQuery({
    queryKey: ["order", id],
    queryFn: () => api<OrderDetail>(`/api/orders/${id}`),
  });
  const [statusId, setStatusId] = useState<number>();
  const refundedStatus = statuses.data?.find((s) => s.name === "Refunded");
  const [note, setNote] = useState("");

  useEffect(() => {
    if (order.data && statusId === undefined)
      setStatusId(order.data.orderStatus);
  }, [order.data, statusId]);

  const change = useMutation({
    mutationFn: () =>
      api(`/api/orders/change-order-status/${id}`, {
        method: "POST",
        json: { statusId, note },
      }),
    onSuccess: () => {
      toast.success(t("Order status updated"));
      queryClient.invalidateQueries({ queryKey: ["order", id] });
      queryClient.invalidateQueries({ queryKey: ["orders"] });
      close();
    },
  });

  if (!order.data)
    return (
      <DialogLoading title={t("Update status")} error={order.error} />
    );

  return (
    <DialogForm
      title={t("Update status")}
      description={t("Order #{0}, currently: {1}", [
        order.data.id,
        ORDER_STATUS[order.data.orderStatusString]?.label ??
          order.data.orderStatusString,
      ])}
      onSubmit={(event) => {
        event.preventDefault();
        change.mutate();
      }}
      submitting={change.isPending}
      submitDisabled={statusId === order.data.orderStatus}
      submitLabel={t("Update status")}
    >
      <div className="grid gap-4">
        <Field label={t("Switch to")} htmlFor="status">
          <SelectInput
            id="status"
            className="w-full"
            value={statusId}
            onValueChange={(value) => setStatusId(Number(value))}
            options={(statuses.data ?? []).map((s) => ({
              value: s.id,
              label: ORDER_STATUS[s.name]?.label ?? s.name,
            }))}
          />
        </Field>
        {refundedStatus && statusId === refundedStatus.id && statusId !== order.data.orderStatus ? (
          <Alert>
            <TriangleAlertIcon aria-hidden />
            <AlertDescription>
              {t("Changing the status does not pay the customer back. To do that, use the order's Refund button.")}
            </AlertDescription>
          </Alert>
        ) : null}
        <Field
          label={t("Note")}
          htmlFor="note"
          hint={t("Saved to the order history.")}
        >
          <Textarea
            id="note"
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
      </div>
    </DialogForm>
  );
}

/** PosOrderSale (api/pos-sales/orders/{id}). */
type PosOrderSale = {
  registerId: number
  registerCode: string
  registerName: string
  warehouseName: string
  shiftId: number
  deviceName: string
  cashierName: string
  tendered: number | null
  change: number | null
  printCount: number
  createdOn: string
  /** Restaurant bill: table or order label ("Bàn 5", "Mang đi #12") and guests. */
  tabLabel: string | null
  guests: number | null
}

/** "Point of sale": the register, shift and cashier of an order sold at the counter, and the cash handed over. */
function OrderPosSale({ orderId }: { orderId: number }) {
  const money = useMoney();
  const sale = useQuery({
    queryKey: ["pos-sale", orderId],
    queryFn: () => api<PosOrderSale>(`/api/pos-sales/orders/${orderId}`),
    meta: { silent: true },
  });
  if (!sale.data) return null;
  const s = sale.data;
  return (
    <DetailSection title={t("Point of sale")}>
      <DetailList>
        <DetailRow label={t("Registers")}>
          <Link to={`/pos-registers/${s.registerId}`} className="font-medium text-primary hover:underline">
            {s.registerCode}
          </Link>{" "}
          <span className="text-muted-foreground">{[s.registerName, s.warehouseName].filter(Boolean).join(" · ")}</span>
        </DetailRow>
        <DetailRow label={t("Shifts")}>
          <Link to={`/pos-shifts/${s.shiftId}`} className="font-medium text-primary hover:underline">
            #{s.shiftId}
          </Link>
        </DetailRow>
        {s.tabLabel ? (
          <DetailRow label={t("Table / order")}>
            {s.tabLabel}
            {s.guests ? <span className="text-muted-foreground"> · {t("{0} guests", [s.guests])}</span> : null}
          </DetailRow>
        ) : null}
        <DetailRow label={t("Cashier")}>{s.cashierName}</DetailRow>
        <DetailRow label={t("Devices")}>{s.deviceName}</DetailRow>
        <DetailRow label={t("Time")}>{formatDateTime(s.createdOn)}</DetailRow>
        {s.tendered != null ? (
          <>
            <DetailRow label={t("Cash tendered")}>{money(s.tendered)}</DetailRow>
            <DetailRow label={t("Change due")}>{money(s.change ?? 0)}</DetailRow>
          </>
        ) : null}
        <DetailRow label={t("Receipts printed")}>{s.printCount.toLocaleString(locale)}</DetailRow>
      </DetailList>
    </DetailSection>
  );
}
