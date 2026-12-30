import { Breadcrumbs } from "@/components/breadcrumbs";
import { ProductListing } from "@/components/product-listing";
import type { SearchParams } from "@/lib/catalog";
import { localizeHtml } from "@/lib/locale";
import { getT } from "@/lib/server-i18n";
import type { Brand } from "@/lib/types";

export async function BrandView({ brand, searchParams }: { brand: Brand; searchParams: Promise<SearchParams> }) {
  const { t, prefix } = await getT();

  return (
    <div className="container-page py-10">
      <Breadcrumbs items={[{ label: t("Trang chủ"), href: "/" }, { label: t("Thương hiệu") }, { label: brand.name }]} />
      <h1 className="mt-4 text-4xl font-semibold">{brand.name}</h1>
      {brand.description && <div className="rich-text mt-4 max-w-3xl" dangerouslySetInnerHTML={{ __html: localizeHtml(brand.description, prefix) }} />}
      <div className="mt-10">
        <ProductListing basePath={`/${brand.slug}`} scope={{ brand: brand.id }} searchParams={searchParams} />
      </div>
    </div>
  );
}
