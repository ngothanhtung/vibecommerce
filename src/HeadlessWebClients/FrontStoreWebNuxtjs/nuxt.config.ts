import tailwindcss from "@tailwindcss/vite";

export default defineNuxtConfig({
  compatibilityDate: "2026-12-01",
  modules: ["@nuxt/fonts", "@nuxt/eslint"],
  css: ["~/assets/css/main.css"],
  vite: {
    plugins: [tailwindcss()],
    // Named here so the development server does not reload the page when it first meets them.
    optimizeDeps: { include: ["@lucide/vue", "leaflet"] },
  },
  devServer: { port: 3001 },
  // Components are named after their file, also in sub-folders.
  components: [{ path: "~/components", pathPrefix: false }],
  fonts: {
    defaults: { subsets: ["latin", "vietnamese"], styles: ["normal"] },
    families: [
      { name: "Be Vietnam Pro", provider: "google", weights: [400, 500, 600, 700], preload: false },
      { name: "Fraunces", provider: "google", weights: ["100 900"], preload: false },
    ],
  },
  nitro: { compressPublicAssets: true },
  experimental: {
    // Would only be used to see that a newer build is online; a missing old file already reloads the page.
    appManifest: false,
  },
  telemetry: false,
  typescript: { typeCheck: false, strict: true },
});
