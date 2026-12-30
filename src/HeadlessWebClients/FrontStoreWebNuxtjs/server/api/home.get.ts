import type { HomeData } from "#shared/types/pages";
import type { ProductList } from "#shared/types/store";
import { ZONE } from "#shared/utils/zones";

export default defineEventHandler(async (event): Promise<HomeData> => {
  const zones: string[] = [ZONE.featured, ZONE.main, ZONE.afterMain];
  const [all, tree, newest] = await Promise.all([
    getWidgets(event),
    getCategoryTree(event),
    publicGet<ProductList>(event, "/products", { sort: "newest", pageSize: 8 }),
  ]);
  const widgets = all.filter((w) => zones.includes(w.zone));
  const menu = tree.filter((c) => c.includeInMenu);

  let builtIn: HomeData["builtIn"] = null;
  if (!widgets.some((w) => w.type !== "HeroWidget")) {
    const products = await publicGet<ProductList>(event, "/products", { sort: "price-desc", pageSize: 48 });
    builtIn = {
      categories: menu.slice(0, 4).map((c) => ({ ...pageLink(c), thumbnailUrl: c.thumbnailUrl })),
      newest: newest.items,
      onSale: products.items.filter((p) => p.price.percentOfSaving > 0).slice(0, 4),
    };
  }
  return {
    widgets,
    featureStrip: !all.some((w) => w.type === "SpaceBarWidget"),
    hero: { image: newest.items.find((p) => p.thumbnailUrl)?.thumbnailUrl ?? null, category: menu[0] ? pageLink(menu[0]) : null },
    builtIn,
  };
});
