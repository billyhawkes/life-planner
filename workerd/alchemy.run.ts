import * as Cluster from "@alchemy.run/effect-cluster";
import * as Kubernetes from "@alchemy.run/kubernetes";
import * as Workerd from "@alchemy.run/workerd";
import * as Alchemy from "alchemy";
import { Effect, FileSystem, Layer } from "effect";
import Api from "./api.ts";

export default Alchemy.Stack("LifePlannerPreview", {
  providers: Layer.mergeAll(Kubernetes.providers(), Workerd.providers(), Cluster.providers()),
  state: Alchemy.localState(),
}, Effect.gen(function* () {
  const api = yield* Api;
  const fs = yield* FileSystem.FileSystem;
  const PAGE = yield* fs.readFileString("../tmp/workerd-tools/page.html").pipe(Effect.orDie);
  yield* api.bind`Document`({ env: { PAGE } });
  return { notes: "http://127.0.0.1:30691/notes" };
}));
