import "server-only";

import { htmlToText, shownAmount } from "./format";
import { localePath } from "./locale";
import { getCurrency, getPrefix } from "./public-data";
import { SITE_URL } from "./seo";
import { getStoreInfo } from "./shared-data";
import { SITE_NAME } from "./site-name";
import { logoOf } from "./theme";
import type { NewsItem, ProductDetail } from "./types";

// What Google reads for rich results: https://developers.google.com/search/docs/appearance/structured-data.
// It has to say the same as the visible page. Everything needs full addresses, so nothing is sent without SITE_URL.

const MAX_DESCRIPTION = 5000;

const organization = { "@type": "Organization", "@id": `${SITE_URL}/#organization`, name: SITE_NAME, url: SITE_URL };

/** Home page: who the store is and the name of the site. */
export async function storeData() {
  if (!SITE_URL) return null;
  const store = await getStoreInfo();
  return {
    "@graph": [
      { ...organization, logo: SITE_URL + logoOf(store) },
      { "@type": "WebSite", "@id": `${SITE_URL}/#website`, name: SITE_NAME, url: SITE_URL, publisher: { "@id": organization["@id"] } },
    ],
  };
}

/** The trail above the page title; the last item is the page itself. */
export async function breadcrumbData(items: { label: string; href?: string }[]) {
  if (!SITE_URL || items.length < 2) return null;
  const prefix = await getPrefix();
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.label,
      item: item.href && SITE_URL + localePath(prefix, item.href),
    })),
  };
}

type Sellable = Pick<ProductDetail, "price" | "isAllowToOrder" | "isCallForPricing" | "stockTrackingIsEnabled" | "stockQuantity">;

const inStock = (item: Sellable) => item.isAllowToOrder && (!item.stockTrackingIsEnabled || item.stockQuantity > 0);

/** Price, availability and rating in the currency of the page. */
export async function productData(product: ProductDetail) {
  if (!SITE_URL) return null;
  const [prefix, currency] = await Promise.all([getPrefix(), getCurrency()]);
  const url = SITE_URL + localePath(prefix, `/${encodeURIComponent(product.slug)}`);

  const sold: Sellable[] = (product.variations.length > 0 ? product.variations : [product]).filter((item) => !item.isCallForPricing);
  const amounts = sold.map((item) => shownAmount(item.price.price, currency)).sort((a, b) => a - b);
  const amount = (value: number) => value.toFixed(currency.decimals);
  const shared = {
    url,
    priceCurrency: currency.code,
    availability: `https://schema.org/${sold.some(inStock) ? "InStock" : "OutOfStock"}`,
    itemCondition: "https://schema.org/NewCondition",
    seller: { "@id": organization["@id"], "@type": "Organization", name: SITE_NAME },
  };
  const offers =
    amounts.length === 0
      ? undefined
      : amounts[0] === amounts[amounts.length - 1]
        ? { "@type": "Offer", price: amount(amounts[0]), ...shared }
        : { "@type": "AggregateOffer", lowPrice: amount(amounts[0]), highPrice: amount(amounts[amounts.length - 1]), offerCount: amounts.length, ...shared };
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

export async function newsData(news: NewsItem) {
  if (!SITE_URL) return null;
  const prefix = await getPrefix();
  return {
    "@type": "NewsArticle",
    headline: news.name,
    description: htmlToText(news.shortContent) || undefined,
    image: news.thumbnailUrl ? [news.thumbnailUrl] : undefined,
    datePublished: news.publishedOn,
    author: organization,
    publisher: organization,
    mainEntityOfPage: SITE_URL + localePath(prefix, `/${encodeURIComponent(news.slug)}`),
  };
}
