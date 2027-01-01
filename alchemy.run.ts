import * as Kubernetes from "@alchemy.run/kubernetes";
import * as Workerd from "@alchemy.run/workerd";
import * as Alchemy from "alchemy";
import * as Command from "alchemy/Command";
import { Effect, Layer } from "effect";
import * as Preview from "./infra/cluster";
import { portForward } from "./infra/port-forward";
import { hostname, port, service } from "./infra/production";
import PlannerApi from "./infra/worker";
import { devServer } from "./infra/website";

export default Alchemy.Stack(
  "LifePlannerPreview",
  {
    providers: Layer.mergeAll(Kubernetes.providers(), Workerd.providers(), Command.providers(), portForward),
    state: Alchemy.localState(),
  },
  Effect.gen(function* () {
    const stage = yield* Alchemy.Stage;
    const dev = yield* Alchemy.ALCHEMY_DEV;
    if (stage === "production" && !dev) {
      yield* PlannerApi;
      return { service, url: `https://${hostname}` };
    }
    if (stage !== "local") return yield* Effect.die("Use --stage local for dev and local deployments.");

    yield* Preview.Ingress;
    yield* PlannerApi;
    return {
      service: `${Preview.host}:${port}`,
      url: dev ? yield* devServer(Preview.url) : Preview.url,
    };
  }),
);
