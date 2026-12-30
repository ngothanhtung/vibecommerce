import type { LayoutData } from "#shared/types/pages";
import type { Menu } from "#shared/types/store";
import { ZONE } from "#shared/utils/zones";

/** Header, footer and store settings of every page. */
export default defineEventHandler(async (event): Promise<LayoutData> => {
  const [store, tree, list, footerWidgets] = await Promise.all([
    getStoreInfo(event),
    getCategoryTree(event),
    publicGet<{ id: number }[]>(event, "/menus").catch(() => []),
    getWidgets(event, [ZONE.footerTop]),
  ]);
  const menus = await Promise.all(list.map((m) => publicFind<Menu>(event, `/menus/${m.id}`).catch(() => null)));

  return {
    site: { name: SITE_NAME, url: SITE_URL, media: `${STORE_API_URL}/user-content/` },
    store: {
      defaultCulture: store.defaultCulture,
      cultures: store.cultures,
      timeZone: store.timeZone,
      theme: store.theme,
      currency: store.currency.code,
      currencies: store.currencies.map((c) => c.code),
    },
    categories: tree.filter((c) => c.includeInMenu).map(menuCategory),
    menus: menus.filter((m) => m !== null).map(({ id, name, items }) => ({ id, name, items: items.map((i) => ({ id: i.id, name: i.name, link: i.link })) })),
    footerWidgets,
  };
});
