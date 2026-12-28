import * as EffectUI from "@alchemy.run/frontend-frameworks/effect-ui";
import { Effect, FileSystem, Path } from "effect";
import { PlannerRoute } from "@/router";

export const buildWebsite = Effect.gen(function* () {
  const ui = yield* EffectUI.make({ output: "spa", target: { platform: "workerd", config: {} } });
  const { clientDirectory } = yield* ui.build().pipe(Effect.orDie);
  if (!clientDirectory) return yield* Effect.die("Missing Effect UI build output");

  // Only known pages get the shell. Unknown paths keep their HTTP 404.
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const redirects = Object.values(PlannerRoute.routes).map(({ path }) => `${path} /index.html 200`);
  yield* fs.writeFileString(path.join(clientDirectory, "_redirects"), redirects.join("\n")).pipe(Effect.orDie);

  const bridge = "@alchemy.run/workerd/Bridge";
  const entry = yield* path.fromFileUrl(new URL(import.meta.resolve(bridge))).pipe(Effect.orDie);
  return {
    assets: { directory: clientDirectory, htmlHandling: "none" },
    build: {
      input: {
        tsconfig: "./tsconfig.alchemy.json",
        resolve: { alias: { [bridge]: entry } },
      },
    },
  } as const;
});
