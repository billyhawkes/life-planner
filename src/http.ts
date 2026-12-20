import { Effect, Layer } from "effect";
import { HttpRouter, HttpServerResponse } from "effect/http";
import { HttpApiBuilder, HttpApiScalar } from "effect/http-api";
import { SqlClient } from "effect/sql";
import { LifePlannerApi } from "@/api";
import { DatabaseLive } from "@/db";
import { mcpLayer } from "@/lib/mcp-handler";
import { plannerPaths } from "@/router";
import { defaultPlannerTimeZone } from "@/lib/planner-date";
import { Goals } from "@/services/goals";
import { goalsHandler } from "@/services/goals/api.builder";
import { Habits } from "@/services/habits";
import { habitsHandler } from "@/services/habits/api.builder";
import { Tasks } from "@/services/tasks";
import { tasksHandler } from "@/services/tasks/api.builder";
import { Notes } from "@/services/notes";
import { notesHandler } from "@/services/notes/api.builder";
import { Timeline } from "@/services/timeline";
import { timelineHandler } from "@/services/timeline/api.builder";
import { Workouts } from "@/services/workouts";
import { workoutsHandler } from "@/services/workouts/api.builder";
import { Budgets } from "@/services/budgets";
import { budgetsHandler } from "@/services/budgets/api.builder";

export const plannerTimeZone = () =>
  new Intl.DateTimeFormat("en", {
    timeZone: process.env.TZ ?? defaultPlannerTimeZone,
  }).resolvedOptions().timeZone;

export const plannerDocument = () => ({
  html: "",
  state: {},
  model: undefined,
  failures: [],
  head:
    process.env.NODE_ENV === "production"
      ? '<script type="module" src="/pwa.js"></script>'
      : "",
  htmlAttributes: `data-planner-time-zone="${plannerTimeZone()}"`,
  bodyAttributes: "",
});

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

export const apiRoutes = Layer.mergeAll(
  HttpApiBuilder.layer(LifePlannerApi, {
    openapiPath: "/api/openapi.json",
  }).pipe(
    Layer.provide(
      Layer.mergeAll(
        workoutsHandler,
        habitsHandler,
        timelineHandler,
        tasksHandler,
        notesHandler,
        goalsHandler,
        budgetsHandler,
      ),
    ),
  ),
  HttpApiScalar.layer(LifePlannerApi, { path: "/api/docs" }),
  mcpLayer,
  HttpRouter.add("GET", "/api/health", ready),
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

export const pageRoutes = (page: HttpServerResponse.HttpServerResponse) =>
  HttpRouter.use((router) =>
    Effect.forEach(plannerPaths, (path) => router.add("GET", path, page), {
      discard: true,
    }),
  );

export const plannerServices = Layer.mergeAll(
  Workouts.baseLayer,
  Habits.baseLayer,
  Tasks.baseLayer,
  Notes.baseLayer,
  Goals.baseLayer,
  Timeline.baseLayer,
  Budgets.baseLayer,
).pipe(Layer.provideMerge(DatabaseLive));
