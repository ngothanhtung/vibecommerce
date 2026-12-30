import type { WatchSource } from "vue";

/**
 * useAsyncData for what a page cannot do without: a failure shows the error page (useAsyncData alone keeps it to itself,
 * and the page would come out empty). `watch` = load again when these change (page number, filters).
 */
export async function usePageData<T>(key: string, load: () => Promise<T>, options: { watch?: WatchSource[] } = {}) {
  const nuxt = useNuxtApp();
  const result = useAsyncData<T, Error>(key, load, options);
  if (options.watch && import.meta.client) watch(result.error, (error) => error && nuxt.runWithContext(() => showError(error)));
  await result;
  if (result.error.value) throw result.error.value;
  return result;
}
