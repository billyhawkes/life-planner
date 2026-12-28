import * as Framework from "@alchemy.run/frontend-frameworks/effect-ui";
import * as Workerd from "@alchemy.run/workerd";
import { Effect, FileSystem } from "effect";

type EffectUIProps<Env extends Workerd.WorkerEnv> = Omit<Workerd.WorkerProps, "assets" | "env"> & {
  readonly routes: Readonly<Record<string, { readonly path: string }>>;
  readonly env: Env;
};

export const EffectUI = <const Env extends Workerd.WorkerEnv>(
  id: string,
  { routes, ...worker }: EffectUIProps<Env>,
) => Effect.gen(function* () {
  const ui = yield* Framework.make({
    output: "spa",
    target: { platform: "workerd", config: {} },
  });
  const { clientDirectory } = yield* ui.build().pipe(Effect.orDie);
  if (!clientDirectory) return yield* Effect.die("Effect UI produced no client assets");

  // Only known browser routes get the SPA; API requests and misses reach the Worker.
  const fs = yield* FileSystem.FileSystem;
  const redirects = Object.values(routes).map(({ path }) => `${path} /index.html 200`);
  yield* fs.writeFileString(`${clientDirectory}/_redirects`, redirects.join("\n")).pipe(Effect.orDie);
  return yield* Workerd.Worker(id, {
    ...worker,
    assets: { directory: clientDirectory, htmlHandling: "none" },
  });
});
