import type { Cart } from "#shared/types/store";

/** The number on the cart in the header, and whether somebody is signed in. Pages are shared by all visitors, so the browser asks for it afterwards. */
export default defineEventHandler(async (event) => {
  setResponseHeader(event, "Cache-Control", "private, no-store");
  const { access, guest } = event.context.vibe.session;
  // Nobody yet: nothing to ask the API.
  if (!access && !guest) return { count: 0, signedIn: false };
  return { count: await shopperGet<Cart>(event, "/cart").then((cart) => cart.itemCount, () => 0), signedIn: Boolean(access) };
});
