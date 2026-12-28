import type { D1Database, R2Bucket } from "@cloudflare/workers-types";
import { D1Client } from "@effect/sql-d1";
import { Assets } from "@krak-stack/registry/assets";
import { R2FileStorage } from "@krak-stack/registry/file-storage/r2";
import { Effect, Layer } from "effect";
import { FetchHttpClient, HttpRouter, HttpServer } from "effect/http";
import { apiRoutes, plannerServices } from "@/http";
import { mcpLayer } from "@/lib/mcp-handler";
import { assetServices, assetSqlNames, owner } from "@/services/assets";
import { intakeRoutes } from "@/services/assets/api.builder";
import { MerchantCsv } from "@/services/budgets/categories";

interface Env {
  DB: D1Database;
  FILES: R2Bucket;
  MERCHANTS: string;
  SITE_URL: string;
}

const files = (env: Env) => assetServices.pipe(
  Layer.provide(R2FileStorage.layer(env.FILES)),
  Layer.provide(D1Client.layer({ db: env.DB, ...assetSqlNames })),
);

const makeApp = async (env: Env) => {
  const services = plannerServices.pipe(
    Layer.provideMerge(D1Client.layer({ db: env.DB })),
    Layer.provide(Layer.succeed(MerchantCsv, env.MERCHANTS)),
  );
  const app = HttpRouter.toWebHandler(Layer.merge(apiRoutes, intakeRoutes(env.SITE_URL)).pipe(
    HttpRouter.provideRequest(Layer.merge(services, files(env))),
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

let handle: ReturnType<typeof makeApp> | undefined;
export default {
  scheduled(_: unknown, env: Env) {
    return Effect.runPromise(Assets.use((assets) => assets.cleanupExpiredUploads(owner))
      .pipe(Effect.provide(files(env)), Effect.asVoid));
  },
  async fetch(request: Request, env: Env) {
    handle ??= makeApp(env).catch((error) => {
      handle = undefined;
      throw error;
    });
    return (await handle)(request);
  },
};
