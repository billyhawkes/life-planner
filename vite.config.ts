import { DevToolsVite } from "@effect/ui-devtools/node";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { PlannerNavigation } from "./src/router";

// Keep the plugin's HMR hooks, but reuse the shared DevTools server.
const { configureServer: _configureDevTools, ...hotReload } =
  DevToolsVite.plugin({ overlay: false });

export default defineConfig({
  plugins: [
    hotReload,
    tailwindcss(),
    VitePWA({
      filename: "service-worker.js",
      manifest: false, // Keep the existing manifest and install shortcuts.
      workbox: {
        globPatterns: ["**/*.{html,js,css,woff2,png,svg,webmanifest}"],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        // Only planner pages get the cached shell. Assets stays network-only.
        navigateFallbackAllowlist: Object.values(PlannerNavigation.routes).map(
          ({ path }) => new RegExp(`^${path.replace(/:\w+/g, "[^/?]+")}(?:\\?.*)?$`),
        ),
      },
    }),
  ],
  resolve: {
    // Registry modules also import the app's EffectCN components through @.
    alias: { "@": `${import.meta.dirname}/src` },
    dedupe: ["effect"],
  },
  build: { outDir: "dist/client", assetsDir: "static" },
  server: {
    port: Number(process.env.PORT) || 3000,
    strictPort: true,
  },
});
