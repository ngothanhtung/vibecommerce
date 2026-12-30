import type { LayoutData } from "#shared/types/pages";

/** Store settings, menus and this site's name; loaded once by app.vue. */
export const useLayoutData = () => useState<LayoutData>("layout");
