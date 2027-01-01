import * as Workerd from "@alchemy.run/workerd";
import { bindWorkerBindings } from "@alchemy.run/workerd/WorkerBindings";
import { Assets } from "@krak-stack/registry/assets";
import { assetUploadScanWorkflowLayer } from "@krak-stack/registry/assets/workflows";
import { Stage } from "alchemy";
import { Effect, FileSystem, Layer, Scope } from "effect";
import { assetStorage, makeRequestHandler } from "@/server";
import { uploadOptions } from "@/services/assets";
import { Default, url } from "./cluster";
import { Homelab } from "./homelab";
import { hostname, port } from "./production";
import { buildWebsite } from "./website";

const props = Effect.gen(function* () {
  const main = "./infra/worker.ts";
  if (globalThis.__ALCHEMY_RUNTIME__) return { main };
  const fs = yield* FileSystem.FileSystem;
  return {
    main, port,
    ...(yield* buildWebsite),
    env: {
      SITE_URL: (yield* Stage) === "local" ? url : `https://${hostname}`,
      MERCHANTS: yield* fs.readFileString("src/services/budgets/merchants.csv").pipe(Effect.orDie),
      DB: yield* Workerd.D1.Database("PlannerDatabase", { migrations: "src/db/migrations" }),
      FILES: yield* Workerd.R2.Bucket("PlannerFiles"),
    },
  };
});

// Alchemy discovers workflow classes during planning, before D1 and R2 exist.
const planningAssets = assetUploadScanWorkflowLayer.pipe(
  Layer.provideMerge(Layer.mock(Assets, { mode: "direct", uploadOptions })),
);

const worker = Effect.gen(function* () {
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

export default Workerd.Worker("PlannerApi", props, Effect.gen(function* () {
  if (globalThis.__ALCHEMY_RUNTIME__) return yield* worker;
  const self = yield* Workerd.Worker;
  yield* bindWorkerBindings(self, self.Props.bindings);
  const pool = (yield* Stage) === "local" ? Default : Homelab;
  return yield* worker.pipe(Effect.provide(pool));
}));
