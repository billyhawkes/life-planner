import { Effect, Layer } from "effect";
import { HttpRouter, HttpServer, HttpServerResponse } from "effect/http";
import { HttpApi, HttpApiBuilder } from "effect/http-api";
import type { SqlClient } from "effect/sql";
import { plannerPaths } from "@/router";
import { Notes } from "@/services/notes";
import { notesHandler } from "@/services/notes/api.builder";
import { NotesApiGroup } from "@/services/notes/api.group";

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
