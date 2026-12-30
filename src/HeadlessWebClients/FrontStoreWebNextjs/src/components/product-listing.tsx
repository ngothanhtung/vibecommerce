import { PackageSearch } from "lucide-react";
import { Suspense } from "react";
import { listProducts, readListingParams, type ProductQuery, type SearchParams } from "@/lib/catalog";
import { getCurrency } from "@/lib/public-data";
import { getT } from "@/lib/server-i18n";
import { ListingFilters, SortSelect } from "./listing-filters";
import { Pagination } from "./pagination";
import { ProductGrid } from "./product-card";

const PAGE_SIZE = 24;

type Listing = {
  basePath: string;
  scope: Pick<ProductQuery, "category" | "brand" | "q">;
  /** Query parameters that define the listing itself (e.g. ?q= on search) and must survive filtering. */
  keep?: Record<string, string>;
};

/**
 * Products of a category / brand with the storefront's filters (sub-categories, brands, price) and sorting, all kept in
 * the URL so listings can be shared and crawled. The first page without filters is part of the static page; the one
 * the address asks for replaces it.
 */
export function ProductListing({ searchParams, ...listing }: Listing & { searchParams: Promise<SearchParams> }) {
  return (
    <Suspense fallback={<ListingView {...listing} query={{}} />}>
      <RequestedListing {...listing} searchParams={searchParams} />
    </Suspense>
  );
}

async function RequestedListing({ searchParams, ...listing }: Listing & { searchParams: Promise<SearchParams> }) {
  return <ListingView {...listing} query={await searchParams} />;
}

export async function ListingView({ basePath, scope, query, keep = {} }: Listing & { query: SearchParams }) {
  const params = readListingParams(query);
  const [{ t }, currency, list] = await Promise.all([
    getT(),
    getCurrency(),
    listProducts({ ...scope, ...params, pageSize: PAGE_SIZE, facets: true }),
  ]);
  const labels = { callForPricing: t("Liên hệ"), outOfStock: t("Hết hàng") };
  const facets = list.facets;
  const values = { categories: params.categories, brands: params.brands, minPrice: params.minPrice, maxPrice: params.maxPrice };

  return (
    <div className="grid gap-10 lg:grid-cols-[15rem_1fr]">
      <aside>
        {facets && (
          <ListingFilters
            categories={facets.categories}
            brands={scope.brand ? [] : facets.brands}
            minPrice={facets.minPrice}
            maxPrice={facets.maxPrice}
            currency={currency}
            values={values}
          />
        )}
      </aside>
      <div>
        <div className="mb-6 flex items-center justify-between gap-4">
          <p className="text-sm text-muted">{t("{0} sản phẩm", list.total)}</p>
          <SortSelect value={params.sort} />
        </div>
        <h2 className="sr-only">{t("Danh sách sản phẩm")}</h2>
        {list.items.length === 0 ? (
          <div className="card flex flex-col items-center gap-3 px-6 py-16 text-center text-muted">
            <PackageSearch className="size-10" />
            <p>{t("Không có sản phẩm nào phù hợp.")}</p>
          </div>
        ) : (
          <ProductGrid products={list.items} labels={labels} columns={3} eager={2} />
        )}
        <Pagination
          basePath={basePath}
          params={{ ...keep, sort: params.sort, ...values }}
          page={list.page}
          pageSize={list.pageSize}
          total={list.total}
        />
      </div>
    </div>
  );
}
