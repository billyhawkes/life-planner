import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": `${import.meta.dirname}/src` },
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
