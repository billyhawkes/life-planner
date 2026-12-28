import type { D1Database, R2Bucket } from "@cloudflare/workers-types";
import { D1Client } from "@effect/sql-d1";
import type { Assets } from "@krak-stack/registry/assets";
import { R2FileStorage } from "@krak-stack/registry/file-storage/r2";
import { type Context, Effect, Layer, Scope } from "effect";
import { FetchHttpClient, HttpEffect, HttpRouter, HttpServer } from "effect/http";
import type { WorkflowEngine } from "effect/workflow";
import { apiRoutes, plannerServices } from "@/http";
import { mcpLayer } from "@/lib/mcp-handler";
import { assetServices, assetSqlNames, backfillUploadExpiry } from "@/services/assets";
import { intakeRoutes } from "@/services/assets/api.builder";
import { MerchantCsv } from "@/services/budgets/categories";

export interface Env {
  DB: D1Database;
  FILES: R2Bucket;
  MERCHANTS: string;
  SITE_URL: string;
}

export const assetStorage = (env: Env) => assetServices.pipe(
  Layer.provide(R2FileStorage.layer(env.FILES)),
  Layer.provide(D1Client.layer({ db: env.DB, ...assetSqlNames })),
);

// MCP calls the same API in-process, with an independent scope for each tool call.
const localClient = Layer.effect(FetchHttpClient.Fetch, Effect.gen(function* () {
  const router = yield* HttpRouter.HttpRouter;
  // The router exposes unknown failures; the HTTP boundary converts them into responses.
  // oxlint-disable-next-line effecttsgo/any-unknown-in-error-context
  const handle = HttpEffect.toWebHandler(router.asHttpEffect());
  return Object.assign((url: RequestInfo | URL, init?: RequestInit) =>
    handle(new Request(url, init)), { preconnect: fetch.preconnect });
}));

type AssetServices = Context.Context<Assets | WorkflowEngine.WorkflowEngine>;

const makeRouter = (env: Env, assets: AssetServices) => {
  const services = Layer.merge(plannerServices, Layer.effectDiscard(backfillUploadExpiry)).pipe(
    Layer.provideMerge(Layer.succeedContext(assets)),
    Layer.provideMerge(D1Client.layer({ db: env.DB })),
    Layer.provide(Layer.succeed(MerchantCsv, env.MERCHANTS)),
  );
  return Layer.mergeAll(
    apiRoutes,
    intakeRoutes(env.SITE_URL),
    mcpLayer.pipe(Layer.provide(FetchHttpClient.layer.pipe(Layer.provide(localClient)))),
  ).pipe(
    HttpRouter.provideRequest(services),
    Layer.provide(HttpServer.layerServices),
    HttpRouter.toHttpEffect,
    Effect.orDie,
  );
};

export const makeRequestHandler = (env: Env, assets: AssetServices, scope: Scope.Scope) => {
  // Backfill can start workflows, so defer it until registration has finished.
  // Give the router only the isolate scope to avoid capturing the first request.
  const build = makeRouter(env, assets).pipe(
    Effect.updateContext<never, Scope.Scope>(() => Scope.Scope.context(scope)),
  );
  let router: Effect.Success<typeof build> | undefined;

  return Effect.gen(function* () {
    // Workerd cancels unfinished I/O when its request ends. Cache only a ready router.
    router ??= yield* build;
    return yield* router;
  });
};
