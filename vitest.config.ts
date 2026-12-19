import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
    dedupe: ["effect"],
  },
  test: {
    include: ["src/{app,components,routes}/**/*.test.ts", "src/router.test.ts"],
    server: {
      deps: {
        // Registry components import app-owned components through the @ alias.
        inline: ["@krak-stack/registry"],
      },
    },
  },
});
