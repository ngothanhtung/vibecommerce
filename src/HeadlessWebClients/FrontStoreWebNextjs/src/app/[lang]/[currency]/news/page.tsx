import type { Metadata } from "next";
import { NewsList } from "@/components/news-list";
import { pageAddresses } from "@/lib/seo";
import { getT } from "@/lib/server-i18n";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("Tin tức"), alternates: await pageAddresses("/news") };
}

export default async function NewsPage({ searchParams }: PageProps<"/[lang]/[currency]/news">) {
  const { t } = await getT();
  return <NewsList title={t("Tin tức")} basePath="/news" searchParams={searchParams} />;
}
