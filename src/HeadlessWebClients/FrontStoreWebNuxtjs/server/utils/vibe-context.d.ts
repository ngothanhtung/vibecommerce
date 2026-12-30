import type { PageLocale } from "#shared/utils/i18n";
import type { Session } from "./session";
import type { UsedData } from "./shared-data";

declare module "h3" {
  interface H3EventContext {
    /** Set by server/middleware/context.ts and shared by a page with the calls it makes to this site's own API. */
    vibe: {
      session: Session;
      /** Missing for addresses without a language (api/revalidate, sitemap.xml…). */
      locale?: PageLocale;
      /** A page: its path without the language, and the query. */
      page?: { path: string; search: string };
      used: UsedData;
    };
  }
}

export {};
