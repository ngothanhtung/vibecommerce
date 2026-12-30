// Settings are read when the server starts, not while building: one build runs anywhere. See .env.example.

const trimmed = (url: string) => url.trim().replace(/\/+$/, "");

export const STORE_API_URL = trimmed(process.env.STORE_API_URL || "https://localhost:7300");
export const STORE_API_BASE = `${STORE_API_URL}/store/v1`;

/** Public address of this site. Without it a production site has no canonical and hreflang links and an empty sitemap. */
export const SITE_URL = trimmed(process.env.SITE_URL || (import.meta.dev ? "http://localhost:3001" : ""));

export const SITE_NAME = process.env.SITE_NAME || "VibeCommerce";

/** Shared secret with FrontStoreApi (its FrontStoreApi:StorefrontKey). Never sent to the browser. */
export const STOREFRONT_KEY = process.env.STOREFRONT_KEY || "";

/** Where the resized images are kept; relative to the folder the server is started in. */
export const IMAGE_CACHE_DIR = process.env.IMAGE_CACHE_DIR || ".cache/images";
