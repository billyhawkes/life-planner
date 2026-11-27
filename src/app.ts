import { Effect, Layer } from "effect";
import { HttpRouter, HttpServerResponse } from "effect/http";
import { HttpApiBuilder, HttpApiScalar } from "effect/http-api";
import { SqlClient } from "effect/sql";
import { build } from "bun";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { AppApi } from "@/api";
import { DatabaseLive } from "@/db";
import { mcpLayer } from "@/lib/mcp-handler";
import { Workouts } from "@/services/workouts";
import { workoutsHandler } from "@/services/workouts/api.builder";
import { readOptions, viewUrl } from "@/services/workouts/helpers";
import { Habits } from "@/services/habits";
import { habitsHandler } from "@/services/habits/api.builder";
import { Tasks } from "@/services/tasks";
import { tasksHandler } from "@/services/tasks/api.builder";
import { Goals } from "@/services/goals";
import { goalsHandler } from "@/services/goals/api.builder";
import { plannerHandler } from "@/services/planner/api.builder";
import { Timeline } from "@/services/timeline";
import { timelineHandler } from "@/services/timeline/api.builder";
import shell from "../public/index.html-template" with { type: "text" };
import basecoatStyles from "../public/basecoat-1.3.0.min.css" with { type: "text" };
import plannerStyles from "../public/planner.css" with { type: "text" };
import icon180 from "../public/icon-180.png" with { type: "file" };
import icon192 from "../public/icon-192.png" with { type: "file" };
import icon512 from "../public/icon-512.png" with { type: "file" };
import iconSvg from "../public/icon.svg" with { type: "text" };
import manifest from "../public/manifest.webmanifest" with { type: "text" };
import pwa from "../public/pwa.js" with { type: "text" };
import serviceWorker from "../public/service-worker.js" with { type: "text" };

const readAsset = (path: string) => readFile(new URL(path, import.meta.url));
const plannerUi = Effect.promise(async () => {
  // Source runs (including tests) build on demand; deployed builds ship the bundle.
  if (import.meta.file === "server.js")
    return HttpServerResponse.text(
      (await readAsset("./planner-ui.js")).toString("utf8"),
      {
        contentType: "text/javascript",
        headers: { "Cache-Control": "no-cache" },
      },
    );
  const { outputs } = await build({
    entrypoints: [fileURLToPath(new URL("./browser/main.ts", import.meta.url))],
    target: "browser",
    define: { __PLANNER_DEV__: String(process.env.NODE_ENV === "development") },
    conditions: process.env.NODE_ENV === "production" ? ["production"] : [],
  });
  return HttpServerResponse.text(await outputs[0].text(), {
    contentType: "text/javascript",
    headers: { "Cache-Control": "no-store" },
  });
});
const [icon180Bytes, icon192Bytes, icon512Bytes] = await Promise.all(
  [icon180, icon192, icon512].map(readAsset),
);
const page = HttpServerResponse.html(
  shell.replace(
    "<!-- pwa -->",
    process.env.NODE_ENV === "production"
      ? '<script type="module" src="/pwa.js"></script>'
      : "",
  ),
);

const ready = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`SELECT 1`;
  return HttpServerResponse.jsonUnsafe({ status: "up" });
}).pipe(
  Effect.timeout("2 seconds"),
  Effect.catch(() =>
    Effect.succeed(
      HttpServerResponse.jsonUnsafe({ status: "down" }, { status: 503 }),
    ),
  ),
);

export const applicationRoutes = Layer.mergeAll(
  HttpApiBuilder.layer(AppApi, { openapiPath: "/api/openapi.json" }).pipe(
    Layer.provide(
      Layer.mergeAll(
        plannerHandler,
        workoutsHandler,
        habitsHandler,
        timelineHandler,
        tasksHandler,
        goalsHandler,
      ),
    ),
  ),
  HttpApiScalar.layer(AppApi, { path: "/api/docs" }),
  mcpLayer,
  ...(["/", "/today", "/week", "/calendar", "/stats", "/menu"] as const).map(
    (path) => HttpRouter.add("GET", path, page),
  ),
  HttpRouter.add(
    "GET",
    "/timeline",
    HttpServerResponse.redirect("/today", { status: 302 }),
  ),
  HttpRouter.add("GET", "/workouts", (request) =>
    Effect.succeed(
      HttpServerResponse.redirect(
        viewUrl(
          readOptions(
            Object.fromEntries(
              new URL(request.url, "http://localhost").searchParams,
            ),
          ),
        ),
        { status: 303 },
      ),
    ),
  ),
  HttpRouter.add("GET", "/planner-ui.js", plannerUi),
  HttpRouter.add(
    "GET",
    "/planner.css",
    HttpServerResponse.text(plannerStyles, {
      contentType: "text/css",
      headers: { "Cache-Control": "no-cache" },
    }),
  ),
  HttpRouter.add(
    "GET",
    "/basecoat-1.3.0.min.css",
    HttpServerResponse.text(basecoatStyles, {
      contentType: "text/css",
      headers: { "Cache-Control": "public, max-age=31536000, immutable" },
    }),
  ),
  HttpRouter.add("GET", "/api/health", ready),
  HttpRouter.add(
    "GET",
    "/icon.svg",
    HttpServerResponse.text(iconSvg, { contentType: "image/svg+xml" }),
  ),
  HttpRouter.add(
    "GET",
    "/manifest.webmanifest",
    HttpServerResponse.text(manifest, {
      contentType: "application/manifest+json",
      headers: { "Cache-Control": "public, max-age=3600" },
    }),
  ),
  HttpRouter.add(
    "GET",
    "/pwa.js",
    HttpServerResponse.text(pwa, { contentType: "text/javascript" }),
  ),
  HttpRouter.add(
    "GET",
    "/service-worker.js",
    HttpServerResponse.text(serviceWorker, {
      contentType: "text/javascript",
      headers: {
        "Cache-Control": "no-cache",
        "Service-Worker-Allowed": "/",
      },
    }),
  ),
  HttpRouter.add(
    "GET",
    "/icon-180.png",
    HttpServerResponse.uint8Array(icon180Bytes, {
      contentType: "image/png",
      headers: { "Cache-Control": "public, max-age=31536000, immutable" },
    }),
  ),
  HttpRouter.add(
    "GET",
    "/icon-192.png",
    HttpServerResponse.uint8Array(icon192Bytes, {
      contentType: "image/png",
      headers: { "Cache-Control": "public, max-age=31536000, immutable" },
    }),
  ),
  HttpRouter.add(
    "GET",
    "/icon-512.png",
    HttpServerResponse.uint8Array(icon512Bytes, {
      contentType: "image/png",
      headers: { "Cache-Control": "public, max-age=31536000, immutable" },
    }),
  ),
  HttpRouter.add("GET", "/api/health/ready", ready),
  HttpRouter.add(
    "GET",
    "/api/health/live",
    HttpServerResponse.jsonUnsafe({ status: "up" }),
  ),
  HttpRouter.add(
    "GET",
    "/api/health/startup",
    HttpServerResponse.jsonUnsafe({ status: "up" }),
  ),
);

export const AppLive = applicationRoutes.pipe(
  HttpRouter.provideRequest(
    Layer.mergeAll(
      Workouts.baseLayer,
      Habits.baseLayer,
      Tasks.baseLayer,
      Goals.baseLayer,
      Timeline.baseLayer,
    ).pipe(Layer.provideMerge(DatabaseLive)),
  ),
);
