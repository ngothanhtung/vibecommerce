import { deleteCookie } from "h3";
import type { ActionResult, Problem } from "#shared/types/store";
import { CULTURE_HEADER } from "#shared/utils/i18n";
import { localePath } from "#shared/utils/locale";

type Query = Record<string, string | number | boolean | null | undefined>;

/**
 * This site's own API (server/api), the same way while rendering on the server and in the browser. The browser never
 * calls FrontStoreApi: the shopper's tokens stay on the server.
 */
export function useApi() {
  const nuxt = useNuxtApp();
  const route = useRoute();
  const { culture, prefix, t } = useI18n();
  const fetcher = useRequestFetch();
  const headers = { [CULTURE_HEADER]: culture };

  /** Data of a page; null = not found. */
  async function find<T>(path: string, query?: Query): Promise<T | null> {
    try {
      return (await fetcher(path, { query, headers, retry: false })) as T;
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      if (status === 404) return null;
      if (status === 401) {
        await toLogin();
        return null;
      }
      throw createError({ statusCode: status && status >= 500 ? status : 500, message: "The store did not answer.", fatal: true });
    }
  }

  async function get<T>(path: string, query?: Query): Promise<T> {
    const data = await find<T>(path, query);
    if (data === null && import.meta.client) throw createError({ statusCode: 404, message: "Not found" });
    return data as T;
  }

  /** The session is over: sign in, then come back. The browser loads the page anew, so nothing of the session stays in memory. */
  async function toLogin() {
    const login = localePath(prefix, `/login?returnUrl=${encodeURIComponent(route.fullPath)}`);
    if (import.meta.client) {
      window.location.assign(login);
      // The page that asked is left as it is until the browser is gone.
      return new Promise<void>(() => {});
    }
    const event = useRequestEvent(nuxt);
    // Otherwise the sign-in page would take the refused token for a session and send the shopper back here.
    for (const name of ["vibe_at", "vibe_rt", "vibe_exp"]) if (event) deleteCookie(event, name, { path: "/" });
    await nuxt.runWithContext(() => navigateTo(login));
  }

  /** Changes something and turns failures into a message the form can show. */
  async function call<T = void>(path: string, { method = "POST", body }: { method?: "POST" | "PUT" | "DELETE"; body?: unknown } = {}): Promise<ActionResult<T>> {
    try {
      return { ok: true, data: (await $fetch(path, { method, body: body as Record<string, unknown>, headers, retry: false })) as T };
    } catch (e) {
      const { statusCode: status, data: problem } = e as { statusCode?: number; data?: Problem };
      if (!status || (status >= 500 && !problem?.title)) return { ok: false, error: t("Không kết nối được tới máy chủ cửa hàng. Vui lòng thử lại.") };
      const fields = problem?.errors;
      const first = fields ? Object.values(fields).flat()[0] : undefined;
      const error = status === 401 && !problem?.title ? t("Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.") : (first ?? problem?.title ?? problem?.detail ?? `HTTP ${status}`);
      return { ok: false, error, code: problem?.code ?? (status === 401 ? "unauthorized" : undefined), fields };
    }
  }

  return { find, get, call };
}
