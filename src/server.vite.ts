import { BunHttpServer } from "@effect/platform-bun";
import { Layer } from "effect";
import { HttpRouter, HttpServer, HttpServerResponse } from "effect/http";
import { document } from "virtual:effect/ui/document";
import {
  apiRoutes,
  pageRoutes,
  plannerServices,
  plannerTimeZone,
} from "@/http";

const page = HttpServerResponse.html(
  document({
    html: "",
    state: {},
    model: undefined,
    failures: [],
    head: "",
    htmlAttributes: `data-planner-time-zone="${plannerTimeZone()}"`,
    bodyAttributes: "",
  }),
);

export default Layer.merge(apiRoutes, pageRoutes(page)).pipe(
  HttpRouter.provideRequest(plannerServices),
  Layer.provide(
    Layer.merge(HttpServer.layerServices, BunHttpServer.layerHttpServices),
  ),
);
