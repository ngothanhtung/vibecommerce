import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { ArrowLeft, Gift, ImageOff, Ticket, Undo2 } from "lucide-react";
import Link from "@/components/link";
import { OrderStatus } from "@/components/order-status";
import { ShipmentTrackingList } from "@/components/shipment-tracking";
import { storeFind } from "@/lib/api";
import { addressLine, formatDate } from "@/lib/format";
import { publicGet } from "@/lib/public-data";
import { getT } from "@/lib/server-i18n";
import { getStoreInfo } from "@/lib/shared-data";
import type { MapSettings, OrderDetail, ShipmentTracking } from "@/lib/types";

export async function generateMetadata({ params }: PageProps<"/[lang]/[currency]/account/orders/[id]">): Promise<Metadata> {
  const [{ t }, { id }] = await Promise.all([getT(), params]);
  return { title: t("Order #{0}", id), robots: { index: false } };
}

export default async function OrderPage({ params }: PageProps<"/[lang]/[currency]/account/orders/[id]">) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const [{ t, culture }, store, order] = await Promise.all([getT(), getStoreInfo(), storeFind<OrderDetail>(`/orders/${id}`)]);
  if (!order) notFound();
  const shipments = (await storeFind<ShipmentTracking[]>(`/orders/${id}/shipments`)) ?? [];
  const map = shipments.length ? await publicGet<MapSettings>("/shipping/map").catch(() => null) : null;

  const totals = order.totals;
  const rows: [string, string, boolean?][] = [
    [t("Subtotal"), totals.subTotalText],
    ...(totals.discountAmount > 0 ? [[t("Discount"), `−${totals.discountAmountText}`] as [string, string]] : []),
    [t("Shipping fee"), totals.shippingFeeAmountText],
    ...(totals.taxAmount > 0 ? [[t("Tax"), totals.taxAmountText] as [string, string]] : []),
    ...(totals.paymentFeeAmount > 0 ? [[t("Payment fee"), totals.paymentFeeAmountText] as [string, string]] : []),
    ...(order.rewardPoints.redeemedPoints > 0
      ? [[t("Reward points ({0} points)", order.rewardPoints.redeemedPoints.toLocaleString(culture)), `−${totals.redeemedRewardPointsAmountText}`] as [string, string]]
      : []),
    ...(totals.giftCardAmount > 0
      ? [[t("Gift cards ({0})", order.giftCards.map((g) => g.code).join(", ")), `−${totals.giftCardAmountText}`] as [string, string]]
      : []),
    [t("Total"), totals.orderTotalText, true],
  ];

  return (
    <section className="space-y-6">
      <Link href="/account/orders" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
        <ArrowLeft className="size-4" /> {t("My orders")}
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-3xl font-semibold">{t("Order #{0}", order.id)}</h2>
        <OrderStatus status={order.status} t={t} />
      </div>
      <p className="text-sm text-muted">{formatDate(order.createdOn, culture, store.timeZone, true)}</p>
      {order.canRequestReturn && (
        <div className="flex flex-wrap items-center gap-3">
          <Link href={`/account/orders/${order.id}/return`} className="btn-outline">
            <Undo2 className="size-4" /> {t("Return items")}
          </Link>
          <span className="text-sm text-muted">{t("Something wrong with your order? Ask to return or exchange it.")}</span>
        </div>
      )}

      <ShipmentTrackingList shipments={shipments} map={map} t={t} culture={culture} timeZone={store.timeZone} />

      <div className="card">
        <ul className="divide-y divide-line">
          {order.items.map((item) => (
            <li key={item.productId} className="flex gap-4 p-5">
              <div className="relative flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-stone-100">
                {item.imageUrl ? <Image src={item.imageUrl} alt="" fill sizes="64px" className="object-cover" /> : <ImageOff className="size-5 text-stone-300" />}
              </div>
              <div className="flex-1 text-sm">
                <p className="font-medium">{item.productName}</p>
                {item.options.length > 0 && <p className="text-muted">{item.options.map((o) => `${o.name}: ${o.value}`).join(" · ")}</p>}
                {item.giftCardRecipient && <p className="text-muted">{t("Gift card for {0}", item.giftCardRecipient)}</p>}
                <p className="mt-1 text-muted">
                  {item.productPriceText} × {item.quantity}
                </p>
              </div>
              <p className="text-sm font-medium">{item.lineTotalText}</p>
            </li>
          ))}
        </ul>
        <dl className="space-y-2 border-t border-line p-5 text-sm">
          {rows.map(([label, value, strong]) => (
            <div key={label} className={`flex justify-between ${strong ? "border-t border-line pt-3 text-base font-semibold" : ""}`}>
              <dt className={strong ? "" : "text-muted"}>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {order.viewedCurrency && (
          <p className="border-t border-line px-5 py-3 text-sm text-muted">
            {t("You ordered with prices in {0}: about {1}.", order.viewedCurrency.code, order.viewedCurrency.orderTotalText)}
          </p>
        )}
        {order.giftCards.some((g) => g.returned) && (
          <p className="flex items-center gap-1.5 border-t border-line px-5 py-3 text-sm text-muted">
            <Ticket className="size-4" />
            {t("The amount paid with gift cards was given back to the cards.")}
          </p>
        )}
        {order.rewardPoints.earnedPoints > 0 && (
          <p className="flex items-center gap-1.5 border-t border-line px-5 py-3 text-sm text-muted">
            <Gift className="size-4" />
            {order.rewardPoints.earnedReversed
              ? t("The {0} reward points of this order were taken back.", order.rewardPoints.earnedPoints.toLocaleString(culture))
              : t("This order earned you {0} reward points.", order.rewardPoints.earnedPoints.toLocaleString(culture))}
          </p>
        )}
      </div>

      <div className="grid gap-6 sm:grid-cols-2">
        {order.shippingAddress && (
          <div className="card p-5 text-sm">
            <p className="font-semibold">{t("Shipping address")}</p>
            <p className="mt-2">
              {order.shippingAddress.contactName} · {order.shippingAddress.phone}
            </p>
            <p className="mt-1 text-muted">{addressLine(order.shippingAddress)}</p>
          </div>
        )}
        <div className="card space-y-1 p-5 text-sm">
          <p className="font-semibold">{t("Payment & shipping")}</p>
          <p className="pt-1">
            <span className="text-muted">{t("Payment method")}:</span> {order.paymentMethod ?? "—"}
          </p>
          <p>
            <span className="text-muted">{t("Shipping")}:</span> {order.shippingMethod ?? "—"}
          </p>
          {order.couponCode && (
            <p>
              <span className="text-muted">{t("Coupon code")}:</span> {order.couponCode}
            </p>
          )}
          {order.orderNote && (
            <p>
              <span className="text-muted">{t("Note")}:</span> {order.orderNote}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
