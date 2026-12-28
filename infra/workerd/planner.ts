import * as Workerd from "@alchemy.run/workerd";
import { Assets } from "@krak-stack/registry/assets";
import { assetUploadScanWorkflowLayer } from "@krak-stack/registry/assets/workflows";
import { Context, Effect, Layer } from "effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";
import { WorkflowEngine } from "effect/workflow";
import { files, makeApp } from "../../src/server";
import { uploadOptions } from "../../src/services/assets";

export const planner = Effect.gen(function* () {
  const { DB, FILES, SITE_URL, MERCHANTS } = yield* Workerd.WorkerEnvironment;
  const env = { DB, FILES, SITE_URL, MERCHANTS };
  // Planning registers the workflow classes before D1 and R2 exist.
  const services = globalThis.__ALCHEMY_RUNTIME__
    ? files(env).pipe(Layer.orDie)
    : assetUploadScanWorkflowLayer.pipe(Layer.provideMerge(Layer.mock(Assets, { mode: "direct", uploadOptions })));
  const assets = yield* Effect.context<Assets | WorkflowEngine.WorkflowEngine>().pipe(
    Effect.map(Context.pick(Assets, WorkflowEngine.WorkflowEngine)),
    Effect.provide(services.pipe(Layer.provideMerge(Workerd.Workflows.layerDurableObjectEngine()))),
  );
  // Only cache a ready handler: workerd cancels I/O shared between requests.
  let handle: Awaited<ReturnType<typeof makeApp>> | undefined;
  return {
    fetch: Effect.gen(function* () {
      const request = yield* HttpServerRequest.toWeb(yield* HttpServerRequest.HttpServerRequest);
      const response = yield* Effect.promise(async () => {
        handle ??= await makeApp(env, assets);
        return handle(request);
      });
      return HttpServerResponse.fromWeb(response, { raw: true });
    }).pipe(Effect.orDie),
  };
});

export default Workerd.Worker("PlannerApi", { main: import.meta.url }, planner);
