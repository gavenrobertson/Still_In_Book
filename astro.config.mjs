import { defineConfig } from "astro/config";

// Set SITE when the domain is known, e.g. SITE=https://example.com npm run build
export default defineConfig({
  site: process.env.SITE,
  trailingSlash: "always",
  build: { format: "directory", assets: "assets" },
});
