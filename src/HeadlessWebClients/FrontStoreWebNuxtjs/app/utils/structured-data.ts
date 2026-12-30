import type { LayoutData } from "#shared/types/pages";
import type { NewsItem, ProductDetail } from "#shared/types/store";
import { htmlToText, shownAmount } from "#shared/utils/format";
import type { PageLocale } from "#shared/utils/i18n";
import { localePath } from "#shared/utils/locale";
import { logoOf } from "#shared/utils/theme";

// What Google reads for rich results: https://developers.google.com/search/docs/appearance/structured-data.
// It has to say the same as the visible page. Everything needs full addresses: useStructuredData sends nothing without SITE_URL.

type Page = { layout: LayoutData; locale: PageLocale };

const MAX_DESCRIPTION = 5000;

const organization = ({ site }: LayoutData) => ({ "@type": "Organization", "@id": `${site.url}/#organization`, name: site.name, url: site.url });

/** Home page: who the store is and the name of the site. */
export function storeData({ layout }: Page) {
  const { site, store } = layout;
  return {
    "@graph": [
      { ...organization(layout), logo: site.url + logoOf(store) },
      { "@type": "WebSite", "@id": `${site.url}/#website`, name: site.name, url: site.url, publisher: { "@id": organization(layout)["@id"] } },
    ],
  };
}

export type Crumb = { label: string; href?: string };

/** The trail above the page title; the last item is the page itself. */
export function breadcrumbData(items: Crumb[], { layout, locale }: Page) {
  if (items.length < 2) return null;
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.label,
      item: item.href && layout.site.url + localePath(locale.prefix, item.href),
    })),
  };
}

type Sellable = Pick<ProductDetail, "price" | "isAllowToOrder" | "isCallForPricing" | "stockTrackingIsEnabled" | "stockQuantity">;

const inStock = (item: Sellable) => item.isAllowToOrder && (!item.stockTrackingIsEnabled || item.stockQuantity > 0);

/** Price, availability and rating in the currency of the page. */
export function productData(product: ProductDetail, { layout, locale }: Page) {
  const { site } = layout;
  const { currency } = locale;
  const url = site.url + localePath(locale.prefix, `/${encodeURIComponent(product.slug)}`);

  const sold: Sellable[] = (product.variations.length > 0 ? product.variations : [product]).filter((item) => !item.isCallForPricing);
  const amounts = sold.map((item) => shownAmount(item.price.price, currency)).sort((a, b) => a - b);
  const [lowest, highest] = [amounts[0], amounts.at(-1)];
  const amount = (value: number) => value.toFixed(currency.decimals);
  const shared = {
    url,
    priceCurrency: currency.code,
    availability: `https://schema.org/${sold.some(inStock) ? "InStock" : "OutOfStock"}`,
    itemCondition: "https://schema.org/NewCondition",
    seller: { "@id": organization(layout)["@id"], "@type": "Organization", name: site.name },
  };
  const offers =
    lowest === undefined || highest === undefined
      ? undefined
      : lowest === highest
        ? { "@type": "Offer", price: amount(lowest), ...shared }
        : { "@type": "AggregateOffer", lowPrice: amount(lowest), highPrice: amount(highest), offerCount: amounts.length, ...shared };
  const aggregateRating =
    product.reviewsCount > 0 && product.ratingAverage != null
      ? { "@type": "AggregateRating", ratingValue: product.ratingAverage.toFixed(1), reviewCount: product.reviewsCount }
      : undefined;
  // Google reports a product without a price or a rating as an error.
  if (!offers && !aggregateRating) return null;

  return {
    "@type": "Product",
    "@id": `${url}#product`,
    name: product.name,
    url,
    description: htmlToText(product.shortDescription || product.description).slice(0, MAX_DESCRIPTION) || undefined,
    image: product.images.length > 0 ? product.images.map((i) => i.url) : undefined,
    sku: product.sku || undefined,
    // Only a real barcode number; anything else is an error for Google.
    gtin: /^(\d{8}|\d{12,14})$/.test(product.gtin ?? "") ? product.gtin : undefined,
    brand: product.brand ? { "@type": "Brand", name: product.brand.name } : undefined,
    offers,
    aggregateRating,
  };
}

export function newsData(news: NewsItem, { layout, locale }: Page) {
  return {
    "@type": "NewsArticle",
    headline: news.name,
    description: htmlToText(news.shortContent) || undefined,
    image: news.thumbnailUrl ? [news.thumbnailUrl] : undefined,
    datePublished: news.publishedOn,
    author: organization(layout),
    publisher: organization(layout),
    mainEntityOfPage: layout.site.url + localePath(locale.prefix, `/${encodeURIComponent(news.slug)}`),
  };
}
