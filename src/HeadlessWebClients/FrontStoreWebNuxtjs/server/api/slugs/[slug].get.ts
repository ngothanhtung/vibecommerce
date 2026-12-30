import type { SlugPage } from "#shared/types/pages";
import type { Brand, CategoryDetail, CmsPage, NewsItem, PageCategory, ProductDetail, SlugTarget } from "#shared/types/store";

/**
 * Storefront-compatible addresses: every product, category, brand, CMS page / page category and news slug lives at
 * "/{slug}", resolved through GET store/v1/slugs/{slug} like the theme shop does.
 */
async function resolve(event: Parameters<typeof publicFind>[0], slug: string): Promise<SlugPage | null> {
  const target = await publicFind<SlugTarget>(event, `/slugs/${encodeURIComponent(slug)}`);
  if (!target) return null;
  const id = target.entityId;
  switch (target.entityType) {
    case "Product": {
      const product = await publicFind<ProductDetail>(event, `/products/${id}`);
      if (!product) return null;
      // The deepest category the product is in.
      const trails = await Promise.all(product.categories.map((c) => getCategoryTrail(event, c.id)));
      return { type: "Product", product, trail: trails.sort((a, b) => b.length - a.length)[0] ?? [] };
    }
    case "Category": {
      const category = await publicFind<CategoryDetail>(event, `/categories/${id}`);
      return category && { type: "Category", category, trail: await getCategoryTrail(event, id) };
    }
    case "Brand": {
      const brand = await publicFind<Brand>(event, `/brands/${id}`);
      return brand && { type: "Brand", brand };
    }
    case "Page": {
      const page = await publicFind<CmsPage>(event, `/pages/${id}`);
      return page && { type: "Page", page };
    }
    case "PageCategory": {
      const category = await publicFind<PageCategory>(event, `/page-categories/${id}`);
      return category && { type: "PageCategory", category };
    }
    case "NewsItem": {
      const news = await publicFind<NewsItem>(event, `/news/${id}`);
      return news && { type: "NewsItem", news };
    }
    case "NewsCategory":
      return { type: "NewsCategory", id, name: target.name };
    default:
      return null;
  }
}

export default defineEventHandler(async (event) => {
  const page = await resolve(event, getRouterParam(event, "slug", { decode: true }) ?? "");
  if (!page) throw createError({ statusCode: 404, message: "Not found" });
  return page;
});
