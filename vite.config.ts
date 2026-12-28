import { NodePath } from "@effect/platform-node";
import { DevToolsVite } from "@effect/ui-devtools/node";
import tailwindcss from "@tailwindcss/vite";
import { Effect, Path } from "effect";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { PlannerNavigation, PlannerRoute } from "./src/router";

// Keep the plugin's HMR hooks, but reuse the shared DevTools server.
const { configureServer: _configureDevTools, ...hotReload } =
  DevToolsVite.plugin({ overlay: false });

const sourceDirectory = Effect.runSync(
  Path.Path.use((path) =>
    path.fromFileUrl(new URL("./src", import.meta.url)),
  ).pipe(Effect.provide(NodePath.layer)),
);

export default defineConfig({
  plugins: [
    hotReload,
    tailwindcss(),
    {
      name: "planner-pages",
      generateBundle() {
        const pages = Object.values(PlannerRoute.routes);
        this.emitFile({
          type: "asset",
          fileName: "_redirects",
          source: pages.map(({ path }) => `${path} /index.html 200`).join("\n"),
        });
      },
    },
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
    alias: { "@": sourceDirectory },
    dedupe: ["effect"],
  },
  optimizeDeps: {
    exclude: ["@krak-stack/registry"],
    include: [
      "effect",
      "effect/ui",
      "effect/ui/html",
      "effect/ui/kit",
      "@effect/ui-devtools",
      // The excluded registry and the app's Markdown adapter share Tiptap.
      // Prebundle the editor's imports together so ProseMirror has one instance.
      "@krak-stack/registry > @tiptap/core",
      "@krak-stack/registry > @tiptap/extension-mention",
      "@krak-stack/registry > @tiptap/pm/history",
      "@krak-stack/registry > @tiptap/pm/model",
      "@krak-stack/registry > @tiptap/pm/state",
      "@krak-stack/registry > @tiptap/pm/view",
    ],
  },
  build: { outDir: "dist/client", assetsDir: "static" },
  server: {
    port: Number(process.env.PORT) || 3000,
    strictPort: true,
  },
});
