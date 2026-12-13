import { Context, Effect, Layer } from "effect";
import { FetchHttpClient } from "effect/http";
import { HttpApiClient } from "effect/http-api";
import { AppApi } from "@/api";

const makeClient = HttpApiClient.make(AppApi);
export type PlannerApi = Effect.Success<typeof makeClient>;

export class PlannerHttp extends Context.Service<PlannerHttp, PlannerApi>()(
  "PlannerHttp",
) {
  static readonly live = Layer.effect(this, makeClient).pipe(
    Layer.provide(FetchHttpClient.layer),
  );
}
