import type { D1Database, R2Bucket } from "@cloudflare/workers-types";
import { D1Client } from "@effect/sql-d1";
import type { Assets } from "@krak-stack/registry/assets";
import { R2FileStorage } from "@krak-stack/registry/file-storage/r2";
import { type Context, Layer } from "effect";
import { FetchHttpClient, HttpRouter, HttpServer } from "effect/http";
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

export const files = (env: Env) => assetServices.pipe(
  Layer.provide(R2FileStorage.layer(env.FILES)),
  Layer.provide(D1Client.layer({ db: env.DB, ...assetSqlNames })),
);

export const makeApp = async (env: Env, assets: Context.Context<Assets | WorkflowEngine.WorkflowEngine>) => {
  const services = Layer.merge(plannerServices, Layer.effectDiscard(backfillUploadExpiry)).pipe(
    Layer.provideMerge(Layer.succeedContext(assets)),
    Layer.provideMerge(D1Client.layer({ db: env.DB })),
    Layer.provide(Layer.succeed(MerchantCsv, env.MERCHANTS)),
  );
  const app = HttpRouter.toWebHandler(Layer.merge(apiRoutes, intakeRoutes(env.SITE_URL)).pipe(
    HttpRouter.provideRequest(services),
    Layer.provideMerge(HttpServer.layerServices),
  ));
  // MCP tools call the same router in-process, without a second HTTP server.
  const localFetch = Object.assign((url: RequestInfo | URL, init?: RequestInit) =>
    app.handler(new Request(url, init)), { preconnect: fetch.preconnect });
  const mcp = HttpRouter.toWebHandler(mcpLayer.pipe(
    Layer.provide(FetchHttpClient.layer.pipe(Layer.provide(Layer.succeed(FetchHttpClient.Fetch, localFetch)))),
    Layer.provideMerge(HttpServer.layerServices),
  ));
  // workerd cancels unfinished initialization when the first request ends.
  await Promise.all([app.ready(), mcp.ready()]);
  return (request: Request) =>
    (new URL(request.url).pathname === "/api/mcp" ? mcp : app).handler(request);
};
