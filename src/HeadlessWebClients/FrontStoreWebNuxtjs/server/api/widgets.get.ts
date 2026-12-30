/** Widgets of the zones in ?zones=cart-top,cart-bottom. */
export default defineEventHandler((event) => getWidgets(event, String(getQuery(event).zones ?? "").split(",")));
