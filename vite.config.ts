import { fileURLToPath } from "node:url";
import { DevToolsVite } from "@effect/ui-devtools/node";
import tailwindcss from "@tailwindcss/vite";
import { plugin as effectUi } from "effect/ui/html/HtmlServerVite";
import { defineConfig } from "vite";

// Keep the plugin's HMR hooks, but reuse the shared DevTools server.
const { configureServer: _configureDevTools, ...hotReload } =
  DevToolsVite.plugin({ overlay: false });

process.env.TZ ??= "America/New_York";

export default defineConfig({
  plugins: [
    hotReload,
    tailwindcss(),
    effectUi({ entry: "/src/server.vite.ts" }),
  ],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
    dedupe: ["effect"],
  },
  optimizeDeps: {
    exclude: ["@krak-stack/registry", "@krak-stack/assets"],
    include: [
      "effect",
      "effect/ui",
      "effect/ui/html",
      "effect/ui/kit",
      "@effect/ui-devtools",
    ],
  },
  server: {
    port: Number(process.env.PORT) || 3000,
    strictPort: true,
  },
});
