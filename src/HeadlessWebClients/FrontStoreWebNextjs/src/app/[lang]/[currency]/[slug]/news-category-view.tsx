import { NewsList } from "@/components/news-list";
import type { SearchParams } from "@/lib/catalog";

export function NewsCategoryView({ id, name, slug, searchParams }: { id: number; name: string; slug: string; searchParams: Promise<SearchParams> }) {
  return <NewsList title={name} categoryId={id} basePath={`/${slug}`} searchParams={searchParams} />;
}
