import type { NextConfig } from "next";

const storeApi = new URL(process.env.STORE_API_URL ?? "https://localhost:7300");
const isDev = process.env.NODE_ENV !== "production";

const nextConfig: NextConfig = {
  // Pages are static (built ahead or on their first visit) with holes for what belongs to one shopper: see README.
  cacheComponents: true,
  // An unknown address waits for its page, so a missing one answers 404 instead of a placeholder with status 200.
  partialPrefetching: false,
  cacheLife: {
    // Changes in the back office refresh pages at once (POST /api/revalidate). The time covers what changes by itself, such as
    // the start of a sale price; without STOREFRONT_KEY nothing announces changes, so it is shorter.
    storefront: { stale: 60, revalidate: process.env.STOREFRONT_KEY ? 300 : 60, expire: 3600 },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  images: {
    // AVIF is the smallest; browsers without it get WebP. An uploaded image never changes (a new one gets a new name).
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 31 * 24 * 60 * 60,
    // Product and news images are served by FrontStoreApi at /user-content.
    remotePatterns: [
      {
        protocol: storeApi.protocol.replace(":", "") as "http" | "https",
        hostname: storeApi.hostname,
        port: storeApi.port,
        pathname: "/user-content/**",
      },
    ],
    // In development the API runs on localhost, which the optimizer refuses by default.
    dangerouslyAllowLocalIP: isDev,
  },
};

export default nextConfig;
