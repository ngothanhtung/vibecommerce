import type { Metadata } from "next";
import Image from "next/image";
import { ImageOff, Undo2 } from "lucide-react";
import Link from "@/components/link";
import { ReturnStatus } from "@/components/return-status";
import { storeApi } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { getT } from "@/lib/server-i18n";
import { getStoreInfo } from "@/lib/shared-data";
import type { ReturnRequest } from "@/lib/types";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Return requests"), robots: { index: false } };
}

export default async function ReturnsPage({ searchParams }: PageProps<"/[lang]/[currency]/account/returns">) {
  const { sent } = await searchParams;
  const [{ t, culture }, store, requests] = await Promise.all([getT(), getStoreInfo(), storeApi<ReturnRequest[]>("/return-requests")]);

  return (
    <section>
      <h2 className="mb-6 font-sans text-lg font-semibold">{t("Return requests")}</h2>
      {typeof sent === "string" && sent && (
        <p className="alert-success mb-6" role="status">
          {t("Your return request {0} has been sent. We will email you when its status changes.", sent)}
        </p>
      )}
      {requests.length === 0 ? (
        <div className="card flex flex-col items-center gap-4 px-6 py-16 text-center">
          <Undo2 className="size-10 text-stone-300" />
          <div>
            <p className="text-muted">{t("You have not requested any return yet.")}</p>
            <p className="mt-1 text-sm text-muted">{t("To return items, open a delivered order and choose “Return items”.")}</p>
          </div>
          <Link href="/account/orders" className="btn-outline">
            {t("My orders")}
          </Link>
        </div>
      ) : (
        <ul className="space-y-4">
          {requests.map((r) => (
            <li key={r.customNumber} className="card p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-medium">{t("Return request #{0}", r.customNumber)}</p>
                  <p className="mt-1 text-sm text-muted">
                    {formatDate(r.createdOn, culture, store.timeZone)} ·{" "}
                    <Link href={`/account/orders/${r.orderId}`} className="hover:text-ink hover:underline">
                      {t("Order #{0}", r.orderId)}
                    </Link>
                  </p>
                </div>
                <ReturnStatus status={r.status} t={t} />
              </div>
              <div className="mt-4 flex items-center gap-4">
                <div className="relative flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-stone-100">
                  {r.imageUrl ? <Image src={r.imageUrl} alt="" fill sizes="56px" className="object-cover" /> : <ImageOff className="size-5 text-stone-300" />}
                </div>
                <div className="text-sm">
                  <p className="font-medium">{r.productName}</p>
                  {r.options.length > 0 && <p className="text-muted">{r.options.map((o) => `${o.name}: ${o.value}`).join(" · ")}</p>}
                  <p className="text-muted">{t("Quantity: {0}", r.quantity)}</p>
                </div>
              </div>
              {(r.reasonForReturn || r.requestedAction || r.customerComments) && (
                <dl className="mt-4 grid gap-1 border-t border-line pt-4 text-sm sm:grid-cols-[11rem_minmax(0,1fr)]">
                  {r.reasonForReturn && (
                    <>
                      <dt className="text-muted">{t("Reason for return")}</dt>
                      <dd>{r.reasonForReturn}</dd>
                    </>
                  )}
                  {r.requestedAction && (
                    <>
                      <dt className="text-muted">{t("Requested action")}</dt>
                      <dd>{r.requestedAction}</dd>
                    </>
                  )}
                  {r.customerComments && (
                    <>
                      <dt className="text-muted">{t("Your comments")}</dt>
                      <dd className="whitespace-pre-line">{r.customerComments}</dd>
                    </>
                  )}
                </dl>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
