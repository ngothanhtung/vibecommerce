import type { H3Event } from "h3";
import type { SpaceBarItem, Widget } from "#shared/types/store";

type IconNode = [tag: string, attributes: Record<string, string | number>][];
let icons: Promise<Record<string, IconNode>> | undefined;

/**
 * A Lucide icon named in the back office (`<i data-lucide="truck">`), as the shapes inside its <svg>. Drawn here because
 * the name is only known at run time: the browser would need the list of all icons.
 */
async function iconShapes(html: string | null | undefined): Promise<string | null> {
  const name = html?.match(/data-lucide=["']([a-z0-9-]+)["']/i)?.[1]?.toLowerCase();
  if (!name) return null;
  icons ??= import("lucide").then((lucide) => lucide.icons as unknown as Record<string, IconNode>);
  const component = name.replace(/(^|-)([a-z0-9])/g, (_, _dash, letter: string) => letter.toUpperCase());
  const all = await icons;
  if (!Object.hasOwn(all, component)) return null;
  return all[component]!.map(([tag, attributes]) => `<${tag} ${Object.entries(attributes).map(([k, v]) => `${k}="${v}"`).join(" ")}/>`).join("");
}

/**
 * Published widgets of some zones, by zone then display order. An API without the endpoint (older FrontStoreApi) or a
 * failure gives none, so the home page falls back to its built-in sections.
 */
export async function getWidgets(event: H3Event, zones?: string[]): Promise<Widget[]> {
  let widgets: Widget[];
  try {
    widgets = await publicGet<Widget[]>(event, "/widgets");
  } catch {
    // Not a page to keep: the widgets are back on the next visit.
    event.context.vibe.used.freshUntil = 0;
    return [];
  }
  const wanted = zones ? widgets.filter((w) => zones.includes(w.zone)) : widgets;
  return Promise.all(
    wanted.map(async (widget) => {
      if (widget.type !== "SpaceBarWidget") return widget;
      const items = await Promise.all(
        (widget.content.items as (SpaceBarItem & { iconHtml?: string | null })[]).map(async ({ iconHtml, ...item }) => ({ ...item, icon: await iconShapes(iconHtml) })),
      );
      return { ...widget, content: { items } };
    }),
  );
}
