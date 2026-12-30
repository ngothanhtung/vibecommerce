import QRCode from "qrcode";
import type { AffiliatePageData } from "#shared/types/pages";
import type { AffiliateAccount, AffiliateCommission, AffiliateDashboard, AffiliatePayout, AffiliateShortLink, Country, Paged, Profile } from "#shared/types/store";
import { queryPage } from "#shared/utils/listing";

const PAGE_SIZE = 10;

/** QR code of a link as a PNG data URL. */
const qr = (text: string) => QRCode.toDataURL(text, { margin: 1, width: 360, errorCorrectionLevel: "M" });

/** Everything /account/affiliate shows. */
export default defineEventHandler(async (event): Promise<AffiliatePageData> => {
  setResponseHeader(event, "Cache-Control", "private, no-store");
  const account = await shopperGet<AffiliateAccount>(event, "/me/affiliate").catch((e) => {
    if (e.statusCode === 401) clearTokens(event);
    throw e;
  });
  const { affiliate } = account;
  if (!affiliate || affiliate.status === "Rejected") {
    if (!account.canApply) return { account, apply: null, details: null };
    const [countries, profile] = await Promise.all([publicGet<Country[]>(event, "/countries"), shopperGet<Profile>(event, "/me")]);
    return { account, apply: { countries, profile }, details: null };
  }
  if (affiliate.status === "Pending") return { account, apply: null, details: null };

  const origin = siteOrigin(event);
  const [dashboard, commissions, payouts, shortLinks, homeQr] = await Promise.all([
    shopperGet<AffiliateDashboard>(event, "/me/affiliate/dashboard?days=30").catch(() => null),
    shopperGet<Paged<AffiliateCommission>>(event, `/me/affiliate/commissions?page=${queryPage(getQuery(event))}&pageSize=${PAGE_SIZE}`),
    shopperGet<AffiliatePayout[]>(event, "/me/affiliate/payouts"),
    affiliate.status === "Active" ? shopperGet<AffiliateShortLink[]>(event, "/me/affiliate/short-links") : [],
    qr(`${origin}/?${new URLSearchParams({ [affiliate.linkParameter]: affiliate.linkValue })}`),
  ]);
  const links = await Promise.all(shortLinks.map(async (link) => ({ ...link, url: `${origin}/go/${link.code}`, qr: await qr(`${origin}/go/${link.code}`) })));
  return { account, apply: null, details: { dashboard, commissions, payouts, links, homeQr } };
});
