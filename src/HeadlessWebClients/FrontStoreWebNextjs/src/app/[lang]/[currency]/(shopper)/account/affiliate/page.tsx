import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Award, ChevronLeft, ChevronRight, Hourglass, Link2 } from "lucide-react";
import QRCode from "qrcode";
import Link from "@/components/link";
import { storeApi, storeFind } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { localizeHtml } from "@/lib/locale";
import { publicGet } from "@/lib/public-data";
import { getT } from "@/lib/server-i18n";
import { getStoreInfo } from "@/lib/shared-data";
import { siteOrigin } from "@/lib/site";
import type { AffiliateAccount, AffiliateCommission, AffiliateDashboard, AffiliatePayout, AffiliateShortLink, Country, Paged, Profile } from "@/lib/types";
import { AffiliateApplyForm, AffiliateLinks, AffiliatePayoutButton, AffiliateProfileForm, AffiliateShortLinks, type ShortLinkRow } from "./affiliate-forms";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Affiliate program"), robots: { index: false } };
}

const PAGE_SIZE = 10;

/** QR code of a link as a PNG data URL (rendered on the server). */
const qr = (text: string) => QRCode.toDataURL(text, { margin: 1, width: 360, errorCorrectionLevel: "M" });

export default async function AffiliatePage({ searchParams }: PageProps<"/[lang]/[currency]/account/affiliate">) {
  const { page: pageParam } = await searchParams;
  const page = Math.max(1, Number(typeof pageParam === "string" ? pageParam : 1) || 1);
  const [{ t, culture, prefix }, store, account] = await Promise.all([getT(), getStoreInfo(), storeApi<AffiliateAccount>("/me/affiliate")]);
  const affiliate = account.affiliate;
  // The store has no affiliate program and the customer is not an affiliate.
  if (!account.program.enabled && !affiliate) notFound();

  const n = (value: number) => value.toLocaleString(culture);
  const rate = (value: number) => `${value.toLocaleString(culture, { maximumFractionDigits: 2 })}%`;
  const date = (iso: string) => formatDate(iso, culture, store.timeZone);
  const program = account.program;
  const windowText = program.attributionDays > 0 ? t("A customer counts for you for {0} days after following your link.", program.attributionDays) : "";

  if (!affiliate || affiliate.status === "Rejected") {
    const [countries, profile] = account.canApply ? await Promise.all([publicGet<Country[]>("/countries"), storeApi<Profile>("/me")]) : [[], null];
    return (
      <section className="space-y-6">
        <h2 className="font-sans text-lg font-semibold">{t("Affiliate program")}</h2>
        <p className="text-muted">
          {t("Share links to our store and earn {0} of the goods of every order placed by the customers you bring.", rate(program.defaultCommissionRate))} {windowText}
        </p>
        {affiliate?.status === "Rejected" && (
          <p className="alert-error">
            {t("Your previous application was not approved.")} {affiliate.statusReason && t("Reason: {0}", affiliate.statusReason)}
          </p>
        )}
        {account.canApply && profile ? (
          <AffiliateApplyForm countries={countries} termsHtml={localizeHtml(program.termsHtml, prefix)} fullName={profile.fullName ?? ""} phone={profile.phoneNumber} />
        ) : (
          <div className="card p-6 text-muted">
            {account.isRegistered ? t("The affiliate program is not open at the moment.") : t("Sign in with a registered account to join the affiliate program.")}
          </div>
        )}
      </section>
    );
  }

  if (affiliate.status === "Pending") {
    return (
      <section>
        <h2 className="mb-6 font-sans text-lg font-semibold">{t("Affiliate program")}</h2>
        <div className="card flex flex-col items-center gap-3 px-6 py-16 text-center">
          <Hourglass className="size-10 text-stone-300" />
          <p className="font-medium">{t("Your application is waiting for approval")}</p>
          <p className="text-muted">{t("We will email you once the store has looked at it.")}</p>
        </div>
      </section>
    );
  }

  const [dashboard, commissions, payouts, shortLinks, origin] = await Promise.all([
    storeFind<AffiliateDashboard>("/me/affiliate/dashboard?days=30"),
    storeApi<Paged<AffiliateCommission>>(`/me/affiliate/commissions?page=${page}&pageSize=${PAGE_SIZE}`),
    storeApi<AffiliatePayout[]>("/me/affiliate/payouts"),
    affiliate.status === "Active" ? storeApi<AffiliateShortLink[]>("/me/affiliate/short-links") : Promise.resolve([]),
    siteOrigin(),
  ]);
  const homeUrl = `${origin}/?${new URLSearchParams({ [affiliate.linkParameter]: affiliate.linkValue })}`;
  const [homeQr, linkRows] = await Promise.all([
    qr(homeUrl),
    Promise.all(
      shortLinks.map(async (link): Promise<ShortLinkRow> => {
        const url = `${origin}/go/${link.code}`;
        return { ...link, url, qr: await qr(url), lastOpened: link.lastClickedOn ? t("Last opened {0}", date(link.lastClickedOn)) : null };
      }),
    ),
  ]);
  const tier = account.tier;
  const rates = account.rates;
  const baseSource =
    rates?.base.source === "Tier" ? t("the {0} tier rate", rates.base.sourceName ?? "") : rates?.base.source === "Affiliate" ? t("your own rate") : t("standard rate");
  const targetLabel: Record<string, string> = { Category: t("Category (and its subcategories)"), Brand: t("Brands"), Product: t("Product") };
  const balance = account.balance;
  const pages = Math.max(1, Math.ceil(commissions.total / commissions.pageSize));
  const maxClicks = Math.max(1, ...(dashboard?.series.map((d) => d.clicks) ?? [0]));
  const commissionStatus: Record<AffiliateCommission["status"], string> = {
    Pending: t("Awaiting approval"),
    Approved: t("Approved"),
    Paid: t("Paid out"),
    Canceled: t("Canceled"),
  };
  const payoutStatus: Record<AffiliatePayout["status"], string> = {
    Requested: t("Requested"),
    Processing: t("Processing"),
    Paid: t("Paid out"),
    Rejected: t("Request rejected"),
  };

  return (
    <section className="space-y-6">
      <div>
        <h2 className="font-sans text-lg font-semibold">{t("Affiliate program")}</h2>
        <p className="mt-2 text-muted">
          {t("You earn {0} of the goods of the orders of the customers you bring.", rate(rates?.base.rate ?? affiliate.commissionRate))} {windowText}{" "}
          {rates && rates.rules.length > 0 && t("Some products have their own rate (see below).")}
        </p>
      </div>
      {affiliate.status === "Suspended" && (
        <p className="alert-error">
          {t("Your affiliate account is paused: your links bring no new commissions for now.")} {affiliate.statusReason && t("Reason: {0}", affiliate.statusReason)}
        </p>
      )}

      {dashboard && (
        <div className="space-y-4">
          <h3 className="font-sans text-base font-semibold">{t("Last {0} days", dashboard.days)}</h3>
          <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
            <div className="card p-5">
              <p className="text-sm text-muted">{t("Visits")}</p>
              <p className="mt-1 text-2xl font-semibold">{n(dashboard.clicks)}</p>
            </div>
            <div className="card p-5">
              <p className="text-sm text-muted">{t("Orders")}</p>
              <p className="mt-1 text-2xl font-semibold">{n(dashboard.orders)}</p>
              <p className="mt-1 text-sm text-muted">{t("Conversion {0}", rate(dashboard.conversionRate))}</p>
            </div>
            <div className="card p-5">
              <p className="text-sm text-muted">{t("Sales")}</p>
              <p className="mt-1 whitespace-nowrap text-xl font-semibold">{dashboard.sales.text}</p>
            </div>
            <div className="card p-5">
              <p className="text-sm text-muted">{t("Commission")}</p>
              <p className="mt-1 whitespace-nowrap text-xl font-semibold">{dashboard.commission.text}</p>
            </div>
          </div>
          <div className="card p-5">
            <p className="mb-3 text-sm text-muted">
              {t("Visits per day")} · {t("dots = days with orders")}
            </p>
            <div className="flex h-28 items-end gap-0.5" role="img" aria-label={t("Visits per day")}>
              {dashboard.series.map((d) => (
                <div key={d.day} className="flex h-full flex-1 flex-col items-center justify-end gap-1" title={`${d.day}: ${d.clicks} · ${d.orders}`}>
                  {d.orders > 0 && <span className="size-1.5 rounded-full bg-accent" />}
                  <div className="w-full rounded-t-sm bg-brand" style={{ height: `${Math.max(2, (d.clicks * 100) / maxClicks)}%` }} />
                </div>
              ))}
            </div>
            {dashboard.sources.length > 0 && (
              <>
                <p className="mt-4 mb-2 text-sm text-muted">{t("Where visits came from")}</p>
                <ul className="grid gap-x-10 gap-y-1 text-sm sm:grid-cols-2">
                  {dashboard.sources.slice(0, 6).map((s) => (
                    <li key={s.source} className="flex justify-between gap-3">
                      <span>{s.source === "direct" ? t("Direct") : s.source}</span>
                      <span className="font-medium">{n(s.clicks)}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>
      )}

      {tier && (tier.current || tier.tiers.length > 0) && (
        <div className="card space-y-4 p-6">
          <div className="flex items-start gap-3">
            <Award className="mt-0.5 size-6 shrink-0 text-accent" />
            <div className="min-w-0 flex-1">
              <p className="text-sm text-muted">{t("Your tier")}</p>
              <p className="text-lg font-semibold">
                {tier.current ? `${tier.current.name} · ${rate(tier.current.rate)}` : t("No tier yet")}
              </p>
              {tier.current?.description && <p className="mt-1 text-sm text-muted">{tier.current.description}</p>}
            </div>
            <div className="text-right">
              <p className="text-sm text-muted">{tier.periodDays > 0 ? t("Approved sales in the last {0} days", tier.periodDays) : t("Approved sales")}</p>
              <p className="font-semibold">{tier.sales.text}</p>
            </div>
          </div>
          {tier.next && tier.remaining ? (
            <div>
              <div className="h-2 overflow-hidden rounded-full bg-stone-100" role="progressbar" aria-valuemin={0} aria-valuemax={100}
                aria-valuenow={Math.round(Math.min(100, (tier.sales.amount * 100) / Math.max(1, tier.next.minSales.amount)))}>
                <div className="h-full rounded-full bg-brand" style={{ width: `${Math.min(100, (tier.sales.amount * 100) / Math.max(1, tier.next.minSales.amount))}%` }} />
              </div>
              <p className="mt-2 text-sm text-muted">{t("{0} more approved sales to reach {1} ({2}).", tier.remaining.text, tier.next.name, rate(tier.next.rate))}</p>
            </div>
          ) : (
            !tier.isLocked && tier.current && <p className="text-sm text-muted">{t("You are at the top tier. Thank you!")}</p>
          )}
          {tier.tiers.length > 1 && (
            <ul className="flex flex-wrap gap-2 text-sm">
              {tier.tiers.map((x) => (
                <li key={x.id} className={`rounded-full border px-3 py-1 ${x.id === tier.current?.id ? "border-brand font-medium" : "border-line text-muted"}`}>
                  {x.name} · {rate(x.rate)} · {x.minSales.amount > 0 ? `≥ ${x.minSales.text}` : t("from the start")}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {rates && rates.rules.length > 0 && (
        <div className="card space-y-3 p-6">
          <h3 className="font-sans text-base font-semibold">{t("Commission rates")}</h3>
          <p className="text-sm text-muted">{t("{0} on most products ({1}). These earn their own rate:", rate(rates.base.rate), baseSource)}</p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-line">
                {rates.rules.map((r) => (
                  <tr key={`${r.targetType}-${r.targetId}`}>
                    <td className="py-2 pr-4 text-muted">{targetLabel[r.targetType] ?? r.targetType}</td>
                    <td className="py-2 pr-4">{r.slug ? <Link className="hover:underline" href={`/${r.slug}`}>{r.name}</Link> : r.name}</td>
                    <td className="py-2 text-right font-medium">{r.rate > 0 ? rate(r.rate) : t("No commission")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <AffiliateLinks parameter={affiliate.linkParameter} value={affiliate.linkValue} homeQr={homeQr} />

      {affiliate.status === "Active" && <AffiliateShortLinks links={linkRows} />}

      <div className="space-y-4">
        <h3 className="font-sans text-base font-semibold">{t("Commission")}</h3>
        {balance && (
          <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
            <div className="card p-5">
              <p className="text-sm text-muted">{t("Awaiting approval")}</p>
              <p className="mt-1 text-xl font-semibold">{balance.pending.text}</p>
              <p className="mt-1 text-xs text-muted">{t("Approved {0} days after the order is completed", program.holdDays)}</p>
            </div>
            <div className="card p-5">
              <p className="text-sm text-muted">{t("Available")}</p>
              <p className="mt-1 text-xl font-semibold">{balance.available.text}</p>
            </div>
            <div className="card p-5">
              <p className="text-sm text-muted">{t("Being paid")}</p>
              <p className="mt-1 text-xl font-semibold">{balance.inPayout.text}</p>
            </div>
            <div className="card p-5">
              <p className="text-sm text-muted">{t("Paid out")}</p>
              <p className="mt-1 text-xl font-semibold">{balance.paid.text}</p>
            </div>
          </div>
        )}
        <div className="card flex flex-wrap items-center justify-between gap-3 p-5">
          <p className="text-sm">
            {account.openPayout
              ? t("Payout #{0} of {1} is being processed.", account.openPayout.id, account.openPayout.amount.text)
              : t("Minimum payout: {0}.", program.minimumPayout.text)}
          </p>
          <AffiliatePayoutButton disabled={!account.canRequestPayout} label={balance && balance.available.amount > 0 ? t("Request a payout of {0}", balance.available.text) : t("Request a payout")} />
        </div>

        {commissions.total === 0 ? (
          <div className="card flex flex-col items-center gap-4 px-6 py-16 text-center">
            <Link2 className="size-10 text-stone-300" />
            <p className="text-muted">{t("No orders yet. Share your links: orders of the customers you bring show up here.")}</p>
          </div>
        ) : (
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-line text-left text-muted">
                <tr>
                  <th className="px-5 py-3 font-medium">{t("Order")}</th>
                  <th className="px-5 py-3 font-medium">{t("Customer")}</th>
                  <th className="px-5 py-3 text-right font-medium">{t("Goods")}</th>
                  <th className="px-5 py-3 text-right font-medium">{t("Commission")}</th>
                  <th className="px-5 py-3 font-medium">{t("Status")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {commissions.items.map((c) => (
                  <tr key={c.id} className="align-top">
                    <td className="whitespace-nowrap px-5 py-3">
                      #{c.orderId}
                      <span className="block text-muted">{date(c.orderedOn)}</span>
                      {c.kind === "Adjustment" && (
                        <span className="block text-muted">{c.amount.amount < 0 ? t("Taken back after payout (order canceled or returned)") : t("Added back after payout")}</span>
                      )}
                    </td>
                    <td className="px-5 py-3">{c.customer}</td>
                    <td className="whitespace-nowrap px-5 py-3 text-right">{c.baseAmount.text}</td>
                    <td className={`whitespace-nowrap px-5 py-3 text-right font-medium ${c.amount.amount < 0 ? "text-danger" : ""}`}>
                      {c.amount.text}
                      {c.kind === "Commission" && <span className="block font-normal text-muted">{rate(c.rate)}</span>}
                    </td>
                    <td className="px-5 py-3">
                      {commissionStatus[c.status] ?? c.status}
                      {c.status === "Pending" && c.eligibleOn && <span className="block text-muted">{t("Approved on {0}", date(c.eligibleOn))}</span>}
                      {c.note && <span className="block text-muted">{c.note}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {pages > 1 && (
              <nav className="flex items-center justify-end gap-2 border-t border-line px-5 py-3 text-sm" aria-label={t("Pages")}>
                <span className="text-muted">{t("Page {0} of {1}", commissions.page, pages)}</span>
                {commissions.page > 1 ? (
                  <Link className="btn-outline px-2 py-1" href={`/account/affiliate?page=${commissions.page - 1}`} aria-label={t("Previous page")}>
                    <ChevronLeft className="size-4" />
                  </Link>
                ) : null}
                {commissions.page < pages ? (
                  <Link className="btn-outline px-2 py-1" href={`/account/affiliate?page=${commissions.page + 1}`} aria-label={t("Next page")}>
                    <ChevronRight className="size-4" />
                  </Link>
                ) : null}
              </nav>
            )}
          </div>
        )}
      </div>

      {payouts.length > 0 && (
        <div className="space-y-4">
          <h3 className="font-sans text-base font-semibold">{t("Payouts")}</h3>
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-line text-left text-muted">
                <tr>
                  <th className="px-5 py-3 font-medium">{t("Payout")}</th>
                  <th className="px-5 py-3 text-right font-medium">{t("Amount")}</th>
                  <th className="px-5 py-3 font-medium">{t("Bank account")}</th>
                  <th className="px-5 py-3 font-medium">{t("Status")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {payouts.map((p) => (
                  <tr key={p.id} className="align-top">
                    <td className="whitespace-nowrap px-5 py-3">
                      #{p.id}
                      <span className="block text-muted">{date(p.createdOn)}</span>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-right font-medium">{p.amount.text}</td>
                    <td className="px-5 py-3">
                      {p.bankName} · {p.accountNumber}
                    </td>
                    <td className="px-5 py-3">
                      {payoutStatus[p.status] ?? p.status}
                      {p.paidOn && (
                        <span className="block text-muted">
                          {date(p.paidOn)} {p.transactionReference}
                        </span>
                      )}
                      {p.note && <span className="block text-muted">{p.note}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <AffiliateProfileForm affiliate={affiliate} />
    </section>
  );
}
