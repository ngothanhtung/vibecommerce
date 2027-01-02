"use client";

import Image from "next/image";
import { useState, useTransition } from "react";
import { ImageOff } from "lucide-react";
import { submitReturnRequest } from "@/app/actions/returns";
import { SubmitButton } from "@/components/form-bits";
import { useT } from "@/components/i18n-provider";
import Link, { useRouter } from "@/components/link";
import type { ReturnForm } from "@/lib/types";

export function ReturnRequestForm({ form }: { form: ReturnForm }) {
  const t = useT();
  const router = useRouter();
  const [quantities, setQuantities] = useState<Record<number, number>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const returnable = form.items.some((i) => i.availableQuantity > 0);

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const items = Object.entries(quantities)
          .filter(([, quantity]) => quantity > 0)
          .map(([orderItemId, quantity]) => ({ orderItemId: Number(orderItemId), quantity }));
        if (items.length === 0) {
          setError(t("Choose the quantity of at least one product to return."));
          return;
        }
        start(async () => {
          const result = await submitReturnRequest(form.orderId, {
            items,
            reasonId: data.get("reasonId") ? Number(data.get("reasonId")) : null,
            actionId: data.get("actionId") ? Number(data.get("actionId")) : null,
            comments: String(data.get("comments") ?? ""),
          });
          if (!result.ok) {
            setError(result.error);
            return;
          }
          router.push(`/account/returns?sent=${encodeURIComponent(result.data.map((r) => `#${r.customNumber}`).join(", "))}`);
        });
      }}
    >
      {error && (
        <p className="alert-error" role="alert">
          {error}
        </p>
      )}
      <div className="card">
        <ul className="divide-y divide-line">
          {form.items.map((item) => (
            <li key={item.orderItemId} className="flex flex-wrap items-center gap-4 p-5">
              <div className="relative flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-stone-100">
                {item.imageUrl ? <Image src={item.imageUrl} alt="" fill sizes="64px" className="object-cover" /> : <ImageOff className="size-5 text-stone-300" />}
              </div>
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-medium">{item.productName}</p>
                {item.options.length > 0 && <p className="text-muted">{item.options.map((o) => `${o.name}: ${o.value}`).join(" · ")}</p>}
                <p className="mt-1 text-muted">
                  {item.productPriceText} · {t("Bought: {0}", item.orderedQuantity)}
                </p>
              </div>
              {item.availableQuantity > 0 ? (
                <label className="flex items-center gap-2 text-sm">
                  <span className="text-muted">{t("Quantity to return")}</span>
                  <select
                    className="input w-20"
                    value={quantities[item.orderItemId] ?? 0}
                    onChange={(e) => setQuantities((q) => ({ ...q, [item.orderItemId]: Number(e.target.value) }))}
                  >
                    {Array.from({ length: item.availableQuantity + 1 }, (_, n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <span className="text-sm text-muted">{t("Already requested")}</span>
              )}
            </li>
          ))}
        </ul>
      </div>

      {returnable ? (
        <div className="max-w-lg space-y-5">
          {form.reasons.length > 0 && (
            <div>
              <label className="label" htmlFor="reasonId">
                {t("Reason for return")}
              </label>
              <select id="reasonId" name="reasonId" className="input" required defaultValue="">
                <option value="" disabled>
                  {t("Choose a reason")}
                </option>
                {form.reasons.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          {form.actions.length > 0 && (
            <div>
              <label className="label" htmlFor="actionId">
                {t("Requested action")}
              </label>
              <select id="actionId" name="actionId" className="input" required defaultValue="">
                <option value="" disabled>
                  {t("Choose what you would like us to do")}
                </option>
                {form.actions.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="label" htmlFor="comments">
              {t("Your comments")}
            </label>
            <textarea id="comments" name="comments" rows={4} maxLength={2000} className="input" placeholder={t("Describe the problem (optional)")} />
          </div>
          <SubmitButton pending={pending}>{t("Submit return request")}</SubmitButton>
        </div>
      ) : (
        <p className="text-sm text-muted">
          {t("Every product of this order already has a return request.")}{" "}
          <Link href="/account/returns" className="text-brand hover:underline">
            {t("Return requests")}
          </Link>
        </p>
      )}
    </form>
  );
}
