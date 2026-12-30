import type { H3Event } from "h3";
import type { MenuCategory } from "#shared/types/pages";
import type { Category, PageLink } from "#shared/types/store";

export type CategoryNode = Category & { children: CategoryNode[] };

/** Published categories as a tree, ordered like the storefront menu (DisplayOrder descending). */
export async function getCategoryTree(event: H3Event): Promise<CategoryNode[]> {
  const categories = await publicGet<Category[]>(event, "/categories");
  const nodes = new Map<number, CategoryNode>(categories.map((c) => [c.id, { ...c, children: [] }]));
  const roots: CategoryNode[] = [];
  for (const node of nodes.values()) {
    const parent = node.parentId != null ? nodes.get(node.parentId) : undefined;
    (parent ? parent.children : roots).push(node);
  }
  const sort = (list: CategoryNode[]) => {
    list.sort((a, b) => b.displayOrder - a.displayOrder || a.name.localeCompare(b.name));
    list.forEach((n) => sort(n.children));
    return list;
  };
  return sort(roots);
}

export const pageLink = ({ id, name, slug }: PageLink): PageLink => ({ id, name, slug });

export const menuCategory = (node: CategoryNode): MenuCategory => ({ ...pageLink(node), children: node.children.map(pageLink) });

/** Root-to-category path for breadcrumbs. */
export async function getCategoryTrail(event: H3Event, id: number): Promise<PageLink[]> {
  const byId = new Map((await publicGet<Category[]>(event, "/categories")).map((c) => [c.id, c]));
  const trail: PageLink[] = [];
  for (let c = byId.get(id); c; c = c.parentId != null ? byId.get(c.parentId) : undefined) trail.unshift(pageLink(c));
  return trail;
}
