import * as D1Client from "@effect/sql-d1/D1Client";
import { Effect, Layer } from "effect";
import { HttpRouter, HttpServer, HttpServerResponse } from "effect/http";
import { HttpApi, HttpApiBuilder } from "effect/http-api";
import type { SqlClient } from "effect/sql";
import { plannerPaths } from "@/router";
import { Notes } from "@/services/notes";
import { notesHandler } from "@/services/notes/api.builder";
import { NotesApiGroup } from "@/services/notes/api.group";

// The benchmark host renders the production document once, as src/app.ts does.
interface Bindings {
  PAGE: string;
  DB: D1Client.D1ClientConfig["db"];
  ASSETS: { fetch(request: Request): Promise<Response> };
}

export const makeHandler = <E>(PAGE: string, database: Layer.Layer<SqlClient.SqlClient, E>) => {
  const page = HttpServerResponse.html(PAGE);
  const api = HttpApi.make("LifePlannerApi").add(NotesApiGroup);
  const routes = Layer.mergeAll(
    HttpApiBuilder.layer(api).pipe(Layer.provide(notesHandler)),
    HttpRouter.use((router) =>
      Effect.forEach(plannerPaths, (path) => router.add("GET", path, page), {
        discard: true,
      }),
    ),
  ).pipe(
    HttpRouter.provideRequest(Notes.baseLayer.pipe(Layer.provide(database))),
    Layer.provideMerge(HttpServer.layerServices),
  );
  return HttpRouter.toWebHandler(routes);
};

let handler: ReturnType<typeof makeHandler> | undefined;
export default {
  fetch(request: Request, env: Bindings) {
    if (/\.[a-z0-9]+$/i.test(new URL(request.url).pathname)) return env.ASSETS.fetch(request);
    handler ??= makeHandler(env.PAGE, D1Client.layer({ db: env.DB }));
    return handler.handler(request);
  },
};
