import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";

/** Cart, checkout, account and sign-in pages say "noindex" themselves: a rule here would also match products such as /cartoon-tee. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", disallow: ["/api/", "/go/"] },
    sitemap: SITE_URL ? `${SITE_URL}/sitemap.xml` : undefined,
  };
}
