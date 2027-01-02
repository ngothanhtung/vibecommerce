import type { Metadata } from "next";
import { Suspense } from "react";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { PagePlaceholder } from "@/components/page-placeholder";
import { ListingView } from "@/components/product-listing";
import type { SearchParams } from "@/lib/catalog";
import { getT } from "@/lib/server-i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Search"), robots: { index: false } };
}

export default function SearchPage({ searchParams }: PageProps<"/[lang]/[currency]/search">) {
  return (
    <Suspense fallback={<PagePlaceholder />}>
      <Results searchParams={searchParams} />
    </Suspense>
  );
}

async function Results({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const [{ t }, params] = await Promise.all([getT(), searchParams]);
  const q = typeof params.q === "string" ? params.q.trim() : "";

  return (
    <div className="container-page py-10">
      <Breadcrumbs items={[{ label: t("Home"), href: "/" }, { label: t("Search") }]} />
      <h1 className="mb-10 mt-4 text-4xl font-semibold">{q ? t("Results for “{0}”", q) : t("All products")}</h1>
      <ListingView basePath="/search" scope={{ q: q || undefined }} query={params} keep={q ? { q } : {}} />
    </div>
  );
}
