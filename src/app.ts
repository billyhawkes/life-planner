import { Effect, FileSystem, Layer, Path } from "effect";
import { HttpRouter, HttpServerResponse, HttpStaticServer } from "effect/http";
import { HtmlServer } from "effect/ui/html";
import {
  apiRoutes,
  pageRoutes,
  plannerDocument,
  plannerServices,
} from "@/http";
import { intakeRoutes } from "@/services/assets/api.builder";

const immutable = { "Cache-Control": "public, max-age=31536000, immutable" };
const revalidate = { "Cache-Control": "no-cache" };

export const applicationRoutes = (clientDirectory: URL) =>
  Layer.unwrap(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const root = yield* path.fromFileUrl(clientDirectory);
      const template = yield* fs.readFileString(path.join(root, "index.html"));
      const page = HttpServerResponse.html(
        HtmlServer.document(template, plannerDocument()),
      );
      const staticFile = yield* HttpStaticServer.make({
        root,
        index: undefined,
      });
      const files = [
        ["/planner-ui.js", revalidate],
        ["/planner.css", revalidate],
        ["/icon-180.png", immutable],
        ["/icon-192.png", immutable],
        ["/icon-512.png", immutable],
        ["/icon.svg", {}],
        ["/manifest.webmanifest", { "Cache-Control": "public, max-age=3600" }],
        ["/pwa.js", {}],
        [
          "/service-worker.js",
          { ...revalidate, "Service-Worker-Allowed": "/" },
        ],
        ["/static/*", immutable],
      ] as const;

      return Layer.mergeAll(
        apiRoutes,
        pageRoutes(page),
        intakeRoutes(page),
        ...files.map(([route, headers]) =>
          HttpRouter.add(
            "GET",
            route,
            staticFile.pipe(Effect.map(HttpServerResponse.setHeaders(headers))),
          ),
        ),
      );
    }),
  );

export const AppLive = (clientDirectory: URL) =>
  applicationRoutes(clientDirectory).pipe(
    HttpRouter.provideRequest(plannerServices),
  );
