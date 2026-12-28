import * as Framework from "@alchemy.run/frontend-frameworks/effect-ui";
import * as Workerd from "@alchemy.run/workerd";
import { bindWorkerBindings } from "@alchemy.run/workerd/WorkerBindings";
import { Effect, FileSystem, Path } from "effect";

// Vite builds the SPA. Workerd bundles the API and its Durable Object exports.
export const EffectUI = Effect.fnUntraced(function* (
  id: string,
  { routes, ...worker }: Omit<Workerd.WorkerProps, "assets" | "build"> & {
    readonly routes: Readonly<Record<string, { readonly path: string }>>;
  },
  implementation: Effect.Effect<Workerd.WorkerShape, never, Workerd.WorkerServices>,
) {
  const ui = yield* Framework.make({ output: "spa", target: { platform: "workerd", config: {} } });
  const { clientDirectory } = yield* ui.build().pipe(Effect.orDie);
  if (!clientDirectory) return yield* Effect.die("Missing Effect UI build output");

  const pool = yield* Workerd.PoolHost;
  const path = yield* Path.Path;
  // Only known pages get the shell. Unknown paths keep their HTTP 404.
  const fs = yield* FileSystem.FileSystem;
  const redirects = Object.values(routes).map(({ path }) => `${path} /index.html 200`);
  yield* fs.writeFileString(path.join(clientDirectory, "_redirects"), redirects.join("\n")).pipe(Effect.orDie);

  const bridge = "@alchemy.run/workerd/Bridge";
  const entry = yield* path.fromFileUrl(new URL(import.meta.resolve(bridge))).pipe(Effect.orDie);
  return yield* Workerd.Worker(id, {
    ...worker,
    assets: { directory: clientDirectory, htmlHandling: "none" },
    build: {
      input: {
        tsconfig: "./tsconfig.alchemy.json",
        resolve: { alias: { [bridge]: entry } },
      },
    },
  }, Effect.gen(function* () {
    const self = yield* Workerd.Worker;
    yield* self.registerPool(pool.host);
    yield* bindWorkerBindings(self, self.Props.bindings);
    return yield* implementation;
  }));
});
