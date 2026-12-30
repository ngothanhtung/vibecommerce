/** Whether the shopper is signed in; the token itself stays on the server. */
export default defineEventHandler((event) => {
  setResponseHeader(event, "Cache-Control", "private, no-store");
  event.context.vibe.used.personal = true;
  return { signedIn: Boolean(event.context.vibe.session.access) };
});
