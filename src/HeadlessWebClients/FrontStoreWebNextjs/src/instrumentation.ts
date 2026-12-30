import { ALL } from "@/lib/cache-tags";
import { STORE_API_BASE } from "@/lib/session-cookies";
import { sharedHeaders } from "@/lib/storefront-server";

const RETRY_MS = 2_000;

/**
 * Pages on disk date from the build or from before a restart, and what changed since then was announced to nobody. So a
 * starting server marks all of them out of date, once the Store API can answer for new ones.
 */
export function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "production" || process.env.NEXT_PHASE === "phase-production-build") return;
  // Without the key nobody announces changes and pages live for a minute only: nothing to do.
  const key = process.env.STOREFRONT_KEY;
  if (key) void refreshAll(key);
}

async function refreshAll(key: string) {
  for (;;) {
    try {
      const store = await fetch(`${STORE_API_BASE}/store`, { headers: sharedHeaders, cache: "no-store" });
      if (store.ok) {
        const res = await fetch(`http://localhost:${process.env.PORT || 3000}/api/revalidate`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Storefront-Key": key },
          body: JSON.stringify({ tags: [ALL] }),
          cache: "no-store",
        });
        if (res.ok) return;
      }
    } catch {
      // The API or this server is not up yet.
    }
    await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
  }
}
