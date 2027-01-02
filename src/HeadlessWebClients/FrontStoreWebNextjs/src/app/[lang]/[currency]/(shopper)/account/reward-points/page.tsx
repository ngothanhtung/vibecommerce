import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ChevronLeft, ChevronRight, Gift } from "lucide-react";
import Link from "@/components/link";
import { storeFind } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { getT } from "@/lib/server-i18n";
import { getStoreInfo } from "@/lib/shared-data";
import type { RewardPoints, RewardPointsEntry } from "@/lib/types";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Reward points"), robots: { index: false } };
}

export default async function RewardPointsPage({ searchParams }: PageProps<"/[lang]/[currency]/account/reward-points">) {
  const { page: pageParam } = await searchParams;
  const page = Math.max(1, Number(typeof pageParam === "string" ? pageParam : 1) || 1);
  const [{ t, culture }, store, points] = await Promise.all([getT(), getStoreInfo(), storeFind<RewardPoints>(`/me/reward-points?page=${page}`)]);
  // 404: the store has no reward points program.
  if (!points) notFound();

  const n = (value: number) => value.toLocaleString(culture);
  const date = (iso: string, withTime = false) => formatDate(iso, culture, store.timeZone, withTime);
  const pages = Math.max(1, Math.ceil(points.total / points.pageSize));
  const typeLabel: Record<RewardPointsEntry["type"], string> = {
    Registration: t("Registration bonus"),
    Purchase: t("Earned with an order"),
    Redeemed: t("Used on an order"),
    Admin: t("Adjusted by the store"),
    PurchaseReversed: t("Taken back (order canceled)"),
    RedeemedReturned: t("Given back (order canceled)"),
    Expired: t("Expired"),
  };
  const stateText = (entry: RewardPointsEntry) => {
    switch (entry.state) {
      case "pending":
        return t("Usable from {0}", date(entry.activatedOn));
      case "active":
        return entry.endOn ? t("{0} left, expires {1}", n(entry.remainingPoints ?? 0), date(entry.endOn)) : t("{0} left", n(entry.remainingPoints ?? 0));
      case "used":
        return t("Used");
      case "expired":
        return t("Expired");
      default:
        return null;
    }
  };

  return (
    <section>
      <h2 className="mb-6 font-sans text-lg font-semibold">{t("Reward points")}</h2>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="card p-5">
          <p className="text-sm text-muted">{t("Points you can use")}</p>
          <p className="mt-1 text-3xl font-semibold">{n(points.balance)}</p>
          <p className="mt-1 text-sm text-muted">{t("Worth {0}", points.balanceAmountText)}</p>
        </div>
        <div className="card p-5">
          <p className="text-sm text-muted">{t("Waiting for activation")}</p>
          <p className="mt-1 text-3xl font-semibold">{n(points.pending)}</p>
        </div>
        <div className="card p-5">
          <p className="text-sm text-muted">{t("Expiring next")}</p>
          <p className="mt-1 text-3xl font-semibold">{n(points.expiringPoints)}</p>
          {points.nextExpiry && <p className="mt-1 text-sm text-muted">{t("On {0}", date(points.nextExpiry))}</p>}
        </div>
      </div>
      <p className="mt-4 text-sm text-muted">
        {t("1 point = {0}. Use your points at checkout.", points.exchangeRateText)}{" "}
        {points.minimumPointsToUse > 0 && t("You need at least {0} points to use them.", n(points.minimumPointsToUse))}
      </p>

      {points.total === 0 ? (
        <div className="card mt-6 flex flex-col items-center gap-4 px-6 py-16 text-center">
          <Gift className="size-10 text-stone-300" />
          <p className="text-muted">{t("You have no reward points yet. Your orders earn reward points.")}</p>
        </div>
      ) : (
        <div className="card mt-6 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-line text-left text-muted">
              <tr>
                <th className="px-5 py-3 font-medium">{t("Date")}</th>
                <th className="px-5 py-3 font-medium">{t("Content")}</th>
                <th className="px-5 py-3 text-right font-medium">{t("Points")}</th>
                <th className="px-5 py-3 font-medium">{t("Status")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {points.items.map((entry) => (
                <tr key={entry.id} className="align-top">
                  <td className="whitespace-nowrap px-5 py-3 text-muted">{date(entry.createdOn, true)}</td>
                  <td className="px-5 py-3">
                    {typeLabel[entry.type] ?? entry.type}
                    {entry.orderId && (
                      <>
                        {" · "}
                        <Link href={`/account/orders/${entry.orderId}`} className="hover:underline">
                          {t("Order #{0}", entry.orderId)}
                        </Link>
                      </>
                    )}
                    {entry.message && <span className="mt-0.5 block text-muted">{entry.message}</span>}
                  </td>
                  <td className={`whitespace-nowrap px-5 py-3 text-right font-medium ${entry.points < 0 ? "text-danger" : "text-emerald-700"}`}>
                    {entry.points > 0 ? "+" : "−"}
                    {n(Math.abs(entry.points))}
                  </td>
                  <td className="px-5 py-3 text-muted">{stateText(entry)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {pages > 1 && (
            <nav className="flex items-center justify-end gap-2 border-t border-line px-5 py-3 text-sm" aria-label={t("Pages")}>
              <span className="text-muted">{t("Page {0} of {1}", points.page, pages)}</span>
              {points.page > 1 ? (
                <Link className="btn-outline px-2 py-1" href={`/account/reward-points?page=${points.page - 1}`} aria-label={t("Previous page")}>
                  <ChevronLeft className="size-4" />
                </Link>
              ) : null}
              {points.page < pages ? (
                <Link className="btn-outline px-2 py-1" href={`/account/reward-points?page=${points.page + 1}`} aria-label={t("Next page")}>
                  <ChevronRight className="size-4" />
                </Link>
              ) : null}
            </nav>
          )}
        </div>
      )}
    </section>
  );
}
