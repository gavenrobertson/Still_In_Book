import { defineConfig } from "astro/config";

// The live address. Change it here when the site gets its own domain, or set SITE for one build.
export default defineConfig({
  site: process.env.SITE || "https://still-in-book.gaven-robertson.workers.dev",
  trailingSlash: "always",
  // Only links marked data-astro-prefetch load early, when pointed at. Never /api/ links.
  prefetch: true,
  build: { format: "directory", assets: "assets" },
});
