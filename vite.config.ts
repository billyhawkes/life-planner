import { NodePath } from "@effect/platform-node";
import { DevToolsVite } from "@effect/ui-devtools/node";
import tailwindcss from "@tailwindcss/vite";
import { Effect, Path } from "effect";
import { plugin as effectUi } from "effect/ui/html/HtmlServerVite";
import { defineConfig } from "vite";

// Keep the plugin's HMR hooks, but reuse the shared DevTools server.
const { configureServer: _configureDevTools, ...hotReload } =
  DevToolsVite.plugin({ overlay: false });

process.env.TZ ??= "America/New_York";

const sourceDirectory = Effect.runSync(
  Path.Path.use((path) =>
    path.fromFileUrl(new URL("./src", import.meta.url)),
  ).pipe(Effect.provide(NodePath.layer)),
);

export default defineConfig({
  plugins: [
    hotReload,
    tailwindcss(),
    effectUi({ entry: "/src/server.vite.ts" }),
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
  build: {
    outDir: "dist/client",
    assetsDir: "static",
    cssCodeSplit: false,
    rolldownOptions: {
      output: {
        entryFileNames: "planner-ui.js",
        assetFileNames: (asset) =>
          asset.names.includes("style.css")
            ? "planner.css"
            : "static/[name]-[hash][extname]",
      },
    },
  },
  server: {
    port: Number(process.env.PORT) || 3000,
    strictPort: true,
  },
});
