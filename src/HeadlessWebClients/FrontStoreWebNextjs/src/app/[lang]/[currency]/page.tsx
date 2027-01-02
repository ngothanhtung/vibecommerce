import type { Metadata } from "next";
import Image from "next/image";
import { ArrowRight, RotateCcw, ShieldCheck, Truck } from "lucide-react";
import { JsonLd } from "@/components/json-ld";
import Link from "@/components/link";
import { ProductGrid } from "@/components/product-card";
import { WidgetZone } from "@/components/widgets/widget-zone";
import { getCategoryTree, listProducts } from "@/lib/catalog";
import type { Translate } from "@/lib/i18n";
import { pageAddresses } from "@/lib/seo";
import { getT } from "@/lib/server-i18n";
import { SITE_NAME } from "@/lib/site-name";
import { storeData } from "@/lib/structured-data";
import { getWidgets, ZONE } from "@/lib/widgets";

export async function generateMetadata(): Promise<Metadata> {
  return { alternates: await pageAddresses("/") };
}

/**
 * Home page = hero, then the widgets of the three zones managed in the back office ("Home page blocks"), like
 * the theme shop: HomeFeatured under the hero, HomeMainContent, HomeAfterMainContent. A published HeroWidget
 * in a home zone replaces the built-in hero and shows where it is placed (HomeFeatured with the lowest order =
 * the top of the page). A store without other widgets gets built-in sections instead.
 */
export default async function HomePage() {
  const [{ t }, widgets, newest] = await Promise.all([getT(), getWidgets(), listProducts({ sort: "newest", pageSize: 8 })]);
  const heroImage = newest.items.find((p) => p.thumbnailUrl)?.thumbnailUrl;
  // A published HeroWidget in a home zone replaces the built-in hero; it shows where the admin placed it.
  const home: string[] = [ZONE.featured, ZONE.main, ZONE.afterMain];
  const all = (widgets ?? []).filter((w) => home.includes(w.zone));
  const firstHero = all.find((w) => w.type === "HeroWidget");
  const zone = (key: string) => all.filter((w) => w.zone === key);
  const strip = !(widgets ?? []).some((w) => w.type === "SpaceBarWidget") && <FeatureStrip t={t} />;

  return (
    <>
      <JsonLd data={await storeData()} />
      {!firstHero && <Hero t={t} image={heroImage} />}
      {!firstHero && strip}
      {all.some((w) => w.type !== "HeroWidget") ? (
        <>
          <WidgetZone widgets={zone(ZONE.featured)} firstHero={firstHero} />
          {firstHero && strip}
          <div id="products" className="scroll-mt-24">
            <WidgetZone widgets={zone(ZONE.main)} firstHero={firstHero} />
          </div>
          <WidgetZone widgets={zone(ZONE.afterMain)} firstHero={firstHero} />
        </>
      ) : (
        <>
          {firstHero && <WidgetZone widgets={all} firstHero={firstHero} />}
          {firstHero && strip}
          <BuiltInSections t={t} newest={newest.items} />
        </>
      )}
    </>
  );
}

async function Hero({ t, image }: { t: Translate; image: string | null | undefined }) {
  const tree = await getCategoryTree();
  const first = tree.find((c) => c.includeInMenu);

  return (
    <section className="border-b border-line bg-brand-soft">
      <div className="container-page grid items-center gap-10 py-14 md:grid-cols-2 md:py-20">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-brand">{SITE_NAME}</p>
          <h1 className="mt-4 text-4xl font-semibold sm:text-5xl lg:text-6xl">{t("The new collection has arrived")}</h1>
          <p className="mt-5 max-w-md text-lg leading-8 text-stone-600">{t("Pick your favourites, check out in a minute and get them delivered to your door.")}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/search?sort=newest" className="btn-primary px-7 py-3">
              {t("Shop now")} <ArrowRight className="size-4" />
            </Link>
            {first && (
              <Link href={`/${first.slug}`} className="btn-outline px-7 py-3">
                {first.name}
              </Link>
            )}
          </div>
        </div>
        {image && (
          <div className="relative aspect-[4/3] overflow-hidden rounded-3xl bg-white shadow-sm md:aspect-square lg:aspect-[4/3]">
            <Image src={image} alt="" fill preload fetchPriority="high" sizes="(min-width: 768px) 50vw, 100vw" className="object-cover" />
          </div>
        )}
      </div>
    </section>
  );
}

/** Shown when the store has no SpaceBarWidget of its own. */
function FeatureStrip({ t }: { t: Translate }) {
  return (
    <section className="container-page grid gap-6 border-b border-line py-8 sm:grid-cols-3">
      {[
        { icon: Truck, title: t("Nationwide delivery"), text: t("Track your orders in your account") },
        { icon: RotateCcw, title: t("Easy returns"), text: t("Free size exchange within 7 days") },
        { icon: ShieldCheck, title: t("Secure payment"), text: t("Cash on delivery, MoMo, Ngân Lượng…") },
      ].map(({ icon: Icon, title, text }) => (
        <div key={title} className="flex items-center gap-4">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand">
            <Icon className="size-5" />
          </span>
          <div>
            <p className="text-sm font-semibold">{title}</p>
            <p className="text-sm text-muted">{text}</p>
          </div>
        </div>
      ))}
    </section>
  );
}

/** Store without widgets (or an API without GET widgets): categories, new arrivals, products on sale. */
async function BuiltInSections({ t, newest }: { t: Translate; newest: Awaited<ReturnType<typeof listProducts>>["items"] }) {
  const [tree, all] = await Promise.all([getCategoryTree(), listProducts({ sort: "price-desc", pageSize: 48 })]);
  const labels = { callForPricing: t("Call for price"), outOfStock: t("Out of stock") };
  const onSale = all.items.filter((p) => p.price.percentOfSaving > 0).slice(0, 4);
  const categories = tree.filter((c) => c.includeInMenu).slice(0, 4);

  return (
    <>
      {categories.length > 0 && (
        <section className="container-page py-14">
          <h2 className="text-3xl font-semibold">{t("Featured categories")}</h2>
          <div className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
            {categories.map((c) => (
              <Link
                key={c.id}
                href={`/${c.slug}`}
                className={`group relative flex aspect-[4/3] items-end overflow-hidden rounded-2xl p-5 ${c.thumbnailUrl ? "bg-stone-200" : "bg-brand hover:bg-brand-hover"}`}
              >
                {c.thumbnailUrl && (
                  <>
                    <Image src={c.thumbnailUrl} alt="" fill sizes="25vw" className="object-cover transition-transform duration-500 group-hover:scale-105" />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" />
                  </>
                )}
                <span className="relative flex items-center gap-2 text-lg font-semibold text-white">
                  {c.name} <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="container-page py-6">
        <div className="mb-8 flex items-end justify-between">
          <h2 className="text-3xl font-semibold">{t("New arrivals")}</h2>
          <Link href="/search?sort=newest" className="text-sm font-medium text-brand hover:underline">
            {t("View all")}
          </Link>
        </div>
        <ProductGrid products={newest} labels={labels} />
      </section>

      {onSale.length > 0 && (
        <section className="container-page py-14">
          <h2 className="mb-8 text-3xl font-semibold">{t("On sale")}</h2>
          <ProductGrid products={onSale} labels={labels} />
        </section>
      )}
    </>
  );
}
