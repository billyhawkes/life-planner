import { NodePath } from "@effect/platform-node";
import { Effect, Path } from "effect";
import { defineConfig } from "vitest/config";

const sourceDirectory = Effect.runSync(
  Path.Path.use((path) =>
    path.fromFileUrl(new URL("./src", import.meta.url)),
  ).pipe(Effect.provide(NodePath.layer)),
);

export default defineConfig({
  resolve: {
    alias: { "@": sourceDirectory },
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
