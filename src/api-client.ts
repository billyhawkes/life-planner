import { Context, Layer } from "effect";
import { FetchHttpClient } from "effect/http";
import { HttpApiClient } from "effect/http-api";
import { LifePlannerApi } from "./api";

export class LifePlannerApiClient extends Context.Service<
  LifePlannerApiClient,
  HttpApiClient.ForApi<typeof LifePlannerApi>
>()(
  "LifePlannerApiClient",
) {
  static readonly live = Layer.effect(this, HttpApiClient.make(LifePlannerApi)).pipe(
    Layer.provide(FetchHttpClient.layer),
  );
}
