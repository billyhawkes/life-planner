import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: [
      "src/app/**/*.test.ts",
      "src/components/**/*.test.ts",
      "src/routes/**/*.test.ts",
      "src/router.test.ts",
    ],
    server: { deps: { inline: ["@krak-stack/registry", "@krak-stack/assets"] } },
  },
});
