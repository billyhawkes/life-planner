import * as Workerd from "@alchemy.run/workerd";
import { Assets } from "@krak-stack/registry/assets";
import { assetUploadScanWorkflowLayer } from "@krak-stack/registry/assets/workflows";
import { Effect, Layer, Scope } from "effect";
import { assetStorage, makeRequestHandler } from "@/server";
import { uploadOptions } from "@/services/assets";

// Alchemy discovers workflow classes during planning, before D1 and R2 exist.
const planningAssets = assetUploadScanWorkflowLayer.pipe(
  Layer.provideMerge(Layer.mock(Assets, { mode: "direct", uploadOptions })),
);

export const worker = Effect.gen(function* () {
  const { DB, FILES, SITE_URL, MERCHANTS } = yield* Workerd.WorkerEnvironment;
  const env = { DB, FILES, SITE_URL, MERCHANTS };
  const services = globalThis.__ALCHEMY_RUNTIME__ ? assetStorage(env) : planningAssets;

  // Workflow registrations and the router must outlive individual requests.
  const scope = yield* Scope.make();
  const assets = yield* services.pipe(
    Layer.provideMerge(Workerd.Workflows.layerDurableObjectEngine()),
    Layer.buildWithScope(scope),
    Effect.orDie,
  );

  return { fetch: makeRequestHandler(env, assets, scope) };
});

export default Workerd.Worker("PlannerApi", { main: import.meta.url }, worker);
