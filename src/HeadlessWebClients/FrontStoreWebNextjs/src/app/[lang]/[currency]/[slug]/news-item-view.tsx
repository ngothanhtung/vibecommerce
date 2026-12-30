import Image from "next/image";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { JsonLd } from "@/components/json-ld";
import Link from "@/components/link";
import { formatDate } from "@/lib/format";
import { localizeHtml } from "@/lib/locale";
import { getT } from "@/lib/server-i18n";
import { getStoreInfo } from "@/lib/shared-data";
import { newsData } from "@/lib/structured-data";
import type { NewsItem } from "@/lib/types";

export async function NewsItemView({ news }: { news: NewsItem }) {
  const [{ t, culture, prefix }, store] = await Promise.all([getT(), getStoreInfo()]);

  return (
    <div className="container-page max-w-3xl py-10">
      <JsonLd data={await newsData(news)} />
      <Breadcrumbs items={[{ label: t("Trang chủ"), href: "/" }, { label: t("Tin tức"), href: "/news" }, { label: news.name }]} />
      <h1 className="mt-4 text-4xl font-semibold">{news.name}</h1>
      <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-muted">
        <time dateTime={news.publishedOn}>{formatDate(news.publishedOn, culture, store.timeZone)}</time>
        {news.categories.map((c) => (
          <Link key={c.id} href={`/${c.slug}`} className="rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-medium text-brand">
            {c.name}
          </Link>
        ))}
      </div>
      {news.thumbnailUrl && (
        <div className="relative mt-8 aspect-video overflow-hidden rounded-2xl bg-stone-100">
          <Image src={news.thumbnailUrl} alt="" fill sizes="(min-width: 768px) 768px, 100vw" className="object-cover" />
        </div>
      )}
      {/* The summary is editor HTML, sanitised by the back office on save. */}
      {news.shortContent && (
        <div className="rich-text mt-8 text-lg leading-8 text-stone-600 [&>:last-child]:mb-0" dangerouslySetInnerHTML={{ __html: localizeHtml(news.shortContent, prefix) }} />
      )}
      <article className="rich-text mt-6" dangerouslySetInnerHTML={{ __html: localizeHtml(news.fullContent, prefix) }} />
    </div>
  );
}
