import type { RouterConfig } from "nuxt/schema";
import { createMemoryHistory, createWebHistory, type RouterHistory } from "vue-router";

/**
 * The language in the address ("/en") is the base of the router, so routes and links are written without it
 * (<NuxtLink to="/cart">). It comes from server/middleware/context.ts, and reaches the browser as <html data-prefix>.
 */
export default {
  history(): RouterHistory {
    const prefix = import.meta.server ? (useRequestEvent()?.context.vibe?.locale?.prefix ?? "") : (document.documentElement.dataset.prefix ?? "");
    const history = import.meta.server ? createMemoryHistory(prefix) : createWebHistory(prefix || "/");
    const { createHref } = history;
    // "/en", not "/en/". On the server <NuxtLink> only asks this for a route object: link home with :to="{ path: '/' }".
    return Object.assign(history, { createHref: (location: string) => (prefix ? createHref(location).replace(/^(\/[^/?#]+)\/(?=$|[?#])/, "$1") : createHref(location)) });
  },
} satisfies RouterConfig;
