"use client";

import { CircleCheck, CircleX, Clock, Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { confirmPayment } from "@/app/actions/checkout";
import { useT } from "@/components/i18n-provider";
import Link from "@/components/link";
import type { ActionResult, OrderPayment } from "@/lib/types";

export function PaymentReturn({ method, data }: { method: string; data: Record<string, string> }) {
  const t = useT();
  const [result, setResult] = useState<ActionResult<OrderPayment> | null>(null);
  const started = useRef(false);

  useEffect(() => {
    // Confirming is safe to repeat, but once per visit is enough.
    if (started.current) return;
    started.current = true;
    confirmPayment(method, data).then(setResult);
  }, [method, data]);

  if (!result) {
    return (
      <>
        <Loader2 className="size-12 animate-spin text-brand" />
        <p className="mt-6 text-muted">{t("Confirming your payment…")}</p>
      </>
    );
  }

  if (!result.ok) {
    return (
      <>
        <CircleX className="size-16 text-danger" strokeWidth={1.5} />
        <h1 className="mt-6 text-3xl font-semibold">{t("Could not confirm the payment")}</h1>
        <p className="mt-4 text-muted">{result.error}</p>
        <Link href="/account/orders" className="btn-outline mt-8">
          {t("My orders")}
        </Link>
      </>
    );
  }

  const { orderId, payment } = result.data;
  const paid = payment.status === "paid" || payment.status === "placed";
  // Paid after the order was canceled: the money is there, the store decides about the order or a refund.
  const late = payment.status === "late";
  const waiting = late || payment.status === "pending";
  const Icon = paid ? CircleCheck : waiting ? Clock : CircleX;
  const message = late ? t("We received your payment, but the order had already been canceled. The store will contact you about the order or a refund.") : payment.message;

  return (
    <>
      <Icon className={`size-16 ${paid ? "text-brand" : waiting ? "text-amber-500" : "text-danger"}`} strokeWidth={1.5} />
      <h1 className="mt-6 text-3xl font-semibold">
        {paid ? t("Payment successful") : late ? t("Your payment came in late") : payment.status === "pending" ? t("Waiting for the payment gateway to confirm") : t("The payment did not go through.")}
      </h1>
      {message && <p className="mt-4 text-muted">{message}</p>}
      <Link href={`/account/orders/${orderId}`} className="btn-primary mt-8">
        {t("View order")}
      </Link>
    </>
  );
}
