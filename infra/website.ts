import * as EffectUI from "@alchemy.run/frontend-frameworks/effect-ui";
import * as Command from "alchemy/Command";
import { Effect, FileSystem, Path } from "effect";
import { PlannerRoute } from "@/router";

export const devServer = Effect.fn("devServer")(function* (url: string) {
  const vite = yield* Command.Dev("Vite", {
    command: "bun ./node_modules/vite/bin/vite.js",
    port: 5173,
    env: { NODE_ENV: "development", PLANNER_API_URL: url },
  });
  return vite.url;
});

export const buildWebsite = Effect.gen(function* () {
  const ui = yield* EffectUI.make({ output: "spa", target: { platform: "workerd", config: {} } });
  const { clientDirectory } = yield* ui.build().pipe(Effect.orDie);
  if (!clientDirectory) return yield* Effect.die("Missing Effect UI build output");

  // Only known pages get the shell. Unknown paths keep their HTTP 404.
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const redirects = Object.values(PlannerRoute.routes).map(({ path }) => `${path} /index.html 200`);
  yield* fs.writeFileString(path.join(clientDirectory, "_redirects"), redirects.join("\n")).pipe(Effect.orDie);

  // Rolldown skips tsconfig paths in dependencies and the generated Worker entry.
  const source = path.resolve("node_modules/alchemy-source/packages");
  const alias = {
    alchemy: `${source}/alchemy/src`,
    "@alchemy.run/workerd": `${source}/workerd/src`,
    "@alchemy.run/sql": `${source}/sql/src`,
    "@alchemy.run/node-utils": `${source}/node-utils/src`,
  };
  return {
    assets: { directory: clientDirectory, htmlHandling: "none" },
    build: { input: { resolve: { alias } } },
  } as const;
});
