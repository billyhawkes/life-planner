import * as Workerd from "@alchemy.run/workerd";
import { Assets } from "@krak-stack/registry/assets";
import { assetUploadScanWorkflowLayer } from "@krak-stack/registry/assets/workflows";
import { Effect, Layer, Scope } from "effect";
import { files, makeApp } from "../../src/server";
import { uploadOptions } from "../../src/services/assets";

export const planner = Effect.gen(function* () {
  const { DB, FILES, SITE_URL, MERCHANTS } = yield* Workerd.WorkerEnvironment;
  // The router and workflow registrations live for the isolate, not a single request.
  const scope = yield* Scope.make();
  const env = { DB, FILES, SITE_URL, MERCHANTS };
  // Planning registers the workflow classes before D1 and R2 exist.
  const services = globalThis.__ALCHEMY_RUNTIME__
    ? files(env).pipe(Layer.orDie)
    : assetUploadScanWorkflowLayer.pipe(Layer.provideMerge(Layer.mock(Assets, { mode: "direct", uploadOptions })));
  const assets = yield* services.pipe(
    Layer.provideMerge(Workerd.Workflows.layerDurableObjectEngine()),
    Layer.buildWithScope(scope),
  );
  // Backfill may start workflows. Only initialize HTTP after registration, and
  // never share unfinished I/O between concurrent workerd requests.
  // Build outside the triggering request's context so routes never capture its method or headers.
  const build = makeApp(env, assets).pipe(Effect.updateContext<never, Scope.Scope>(() => Scope.Scope.context(scope)));
  let ready: Effect.Success<typeof build> | undefined;
  return { fetch: Effect.gen(function* () {
    ready ??= yield* build;
    return yield* ready;
  }) };
});

export default Workerd.Worker("PlannerApi", { main: import.meta.url }, planner);
