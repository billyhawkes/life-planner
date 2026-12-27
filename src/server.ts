import type { D1Database, R2Bucket } from "@cloudflare/workers-types";
import { D1Client } from "@effect/sql-d1";
import { Effect, Layer, Stream } from "effect";
import { FetchHttpClient, HttpRouter, HttpServer, HttpServerResponse } from "effect/http";
import { apiRoutes, pageRoutes, plannerServices } from "@/http";
import { mcpLayer } from "@/lib/mcp-handler";
import { AssetStore } from "@/services/assets";
import { intakeRoutes } from "@/services/assets/api.builder";
import { MerchantCsv } from "@/services/budgets/categories";

interface Env {
  DB: D1Database;
  FILES: R2Bucket;
  MERCHANTS: string;
  PAGE: string;
  SITE_URL: string;
}

const makeApp = (env: Env) => {
  const page = HttpServerResponse.html(env.PAGE);
  const services = plannerServices.pipe(
    Layer.provideMerge(D1Client.layer({ db: env.DB })),
    Layer.provide(Layer.succeed(MerchantCsv, env.MERCHANTS)),
  );
  const files = Layer.succeed(AssetStore, {
    get: (id) => Effect.tryPromise(() => env.FILES.get(`assets/${id}`)).pipe(
      Effect.map((file) => file ? Stream.fromAsyncIterable(file.body, (error) => error) : null),
    ),
    put: (id, data) => Effect.tryPromise(() => env.FILES.put(`assets/${id}`, data)).pipe(Effect.asVoid),
    remove: (id) => Effect.tryPromise(() => env.FILES.delete(`assets/${id}`)),
  });
  const app = HttpRouter.toWebHandler(Layer.mergeAll(
    apiRoutes, pageRoutes(page), intakeRoutes(page, env.SITE_URL),
  ).pipe(
    HttpRouter.provideRequest(Layer.merge(services, files)),
    Layer.provideMerge(HttpServer.layerServices),
  ));
  // MCP tools call the same router in-process, without a second HTTP server.
  const localFetch = Object.assign((url: RequestInfo | URL, init?: RequestInit) =>
    app.handler(new Request(url, init)), { preconnect: fetch.preconnect });
  const mcp = HttpRouter.toWebHandler(mcpLayer.pipe(
    Layer.provide(FetchHttpClient.layer.pipe(Layer.provide(Layer.succeed(FetchHttpClient.Fetch, localFetch)))),
    Layer.provideMerge(HttpServer.layerServices),
  ));
  return (request: Request) =>
    (new URL(request.url).pathname === "/api/mcp" ? mcp : app).handler(request);
};

let handle: ReturnType<typeof makeApp> | undefined;
export default {
  fetch(request: Request, env: Env) {
    handle ??= makeApp(env);
    return handle(request);
  },
};
