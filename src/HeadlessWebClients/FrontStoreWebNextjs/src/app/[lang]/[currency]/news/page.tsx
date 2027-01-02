import type { Metadata } from "next";
import { NewsList } from "@/components/news-list";
import { pageAddresses } from "@/lib/seo";
import { getT } from "@/lib/server-i18n";
import { SITE_NAME } from "@/lib/site-name";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("News"), description: t("News and articles from {0}.", SITE_NAME), alternates: await pageAddresses("/news") };
}

export default async function NewsPage({ searchParams }: PageProps<"/[lang]/[currency]/news">) {
  const { t } = await getT();
  return <NewsList title={t("News")} basePath="/news" searchParams={searchParams} />;
}
