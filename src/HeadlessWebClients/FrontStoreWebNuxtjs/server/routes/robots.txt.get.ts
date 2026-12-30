/** Cart, checkout, account and sign-in pages say "noindex" themselves: a rule here would also match products such as /cartoon-tee. */
export default defineEventHandler((event) => {
  setResponseHeader(event, "Content-Type", "text/plain; charset=utf-8");
  return ["User-Agent: *", "Disallow: /api/", "Disallow: /go/", ...(SITE_URL ? ["", `Sitemap: ${SITE_URL}/sitemap.xml`] : []), ""].join("\n");
});
