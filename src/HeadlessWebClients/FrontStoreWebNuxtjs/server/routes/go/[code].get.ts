/**
 * Affiliate short link /go/{code}: the Store API counts the open and answers the page with the affiliate's link
 * parameters (root-relative); the visit is then recorded like any affiliate link. Unknown codes go home.
 */
export default defineEventHandler(async (event) => {
  const code = getRouterParam(event, "code") ?? "";
  let target = "/";
  if (/^[A-Za-z0-9]{1,32}$/.test(code)) {
    try {
      const res = await callStore(event, `/affiliates/short-links/${code}`, { anonymous: true });
      const url = res.ok ? ((await res.json()) as { url?: string }).url : undefined;
      // Only paths of this site (never another host).
      if (url && url.startsWith("/") && !url.startsWith("//") && !url.includes("\\")) target = url;
    } catch {
      // API down: still land the visitor on the home page.
    }
  }
  return sendRedirect(event, new URL(target, siteOrigin(event)).href, 302);
});
