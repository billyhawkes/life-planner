import { Assets } from "@krak-stack/registry/assets";
import { Effect, Layer, Option } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse as Response } from "effect/http";
import { budgetIntakeRoutes } from "@/services/budgets/api.builder";
import { owner } from "./index";

// Only PATCH (rename) gets update permission. Uploads cannot replace an original.
const assetRoutes = Assets.apiLayer({
  resolve: Effect.gen(function* () {
    const request = yield* Effect.serviceOption(HttpServerRequest.HttpServerRequest);
    return {
      ...owner,
      permissions: Option.isSome(request) && request.value.method === "PATCH"
        ? ["update"] as const
        : ["list", "read", "create", "delete"] as const,
    };
  }),
});

export const intakeRoutes = (origin: string) => Layer.merge(assetRoutes, budgetIntakeRoutes).pipe(
  Layer.provide(HttpRouter.middleware()((next) => Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    if (request.method !== "GET" && request.method !== "HEAD" && request.headers.origin !== origin)
      return Response.empty({ status: 403 });
    return Response.setHeaders(yield* next, {
      "cache-control": "private, no-store, no-transform", "referrer-policy": "no-referrer", "x-frame-options": "DENY",
    });
  })).layer),
);
