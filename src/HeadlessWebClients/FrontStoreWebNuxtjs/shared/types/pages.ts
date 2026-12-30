// Answers of this site's own API (server/api), one per page or part of a page.
import type {
  AffiliateAccount,
  AffiliateCommission,
  AffiliateDashboard,
  AffiliatePayout,
  AffiliateShortLink,
  Brand,
  CategoryDetail,
  CmsPage,
  Country,
  Menu,
  MenuItem,
  NewsItem,
  PageCategory,
  PageLink,
  Paged,
  ProductDetail,
  ProductSummary,
  Profile,
  StoreInfo,
  Widget,
} from "./store";

/** This site itself. `url` = SITE_URL ("" when it is not set in production); `media` = where the API's images start. */
export type SiteInfo = { name: string; url: string; media: string };

export type MenuCategory = PageLink & { children: PageLink[] };

/** GET /api/layout: what every page needs. */
export type LayoutData = {
  site: SiteInfo;
  store: Pick<StoreInfo, "defaultCulture" | "cultures" | "timeZone" | "theme"> & { currency: string; currencies: string[] };
  categories: MenuCategory[];
  menus: (Pick<Menu, "id" | "name"> & { items: Pick<MenuItem, "id" | "name" | "link">[] })[];
  footerWidgets: Widget[];
};

/** GET /api/home. `builtIn`: sections of a store without widgets of its own. */
export type HomeData = {
  widgets: Widget[];
  /** The store has no "why shop here" strip of its own. */
  featureStrip: boolean;
  hero: { image: string | null; category: PageLink | null };
  builtIn: { categories: (PageLink & { thumbnailUrl: string | null })[]; newest: ProductSummary[]; onSale: ProductSummary[] } | null;
};

/** GET /api/slugs/{slug}: what lives at /{slug}. `trail`: categories from the root, for the breadcrumbs. */
export type SlugPage =
  | { type: "Product"; product: ProductDetail; trail: PageLink[] }
  | { type: "Category"; category: CategoryDetail; trail: PageLink[] }
  | { type: "Brand"; brand: Brand }
  | { type: "Page"; page: CmsPage }
  | { type: "PageCategory"; category: PageCategory }
  | { type: "NewsItem"; news: NewsItem }
  | { type: "NewsCategory"; id: number; name: string };

/** url = {this site}/go/{code}; qr = PNG data URL. */
export type ShortLinkRow = AffiliateShortLink & { url: string; qr: string };

/** GET /api/affiliate. `apply`: the application form can be shown; `details`: once the store approved the affiliate. */
export type AffiliatePageData = {
  account: AffiliateAccount;
  apply: { countries: Country[]; profile: Profile } | null;
  details: { dashboard: AffiliateDashboard | null; commissions: Paged<AffiliateCommission>; payouts: AffiliatePayout[]; links: ShortLinkRow[]; homeQr: string } | null;
};
