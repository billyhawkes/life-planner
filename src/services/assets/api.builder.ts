import { CurrentActor } from "@krak-stack/registry/access";
import { Assets, AssetsAccess } from "@krak-stack/registry/assets";
import { Config, Effect, Layer, Schema } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { assetsRuntime } from "./index";
import { assetsPath } from "@/routes/assets/route";
import { budgetIntakeRoutes } from "@/services/budgets/api.builder";
import { Budgets } from "@/services/budgets";
import { budgetImportWorkflowLayer } from "@/services/budgets/workflows";
import { DatabaseLive, DatabaseTest } from "@/db";

const browserHeaders = {
  "cache-control": "private, no-store",
  "referrer-policy": "no-referrer",
  "x-frame-options": "DENY",
};
const permissions = AssetsAccess.permissionsForRoles(["owner"]);
const actor: CurrentActor = {
  actor: {
    type: "user",
    userId: "planner-owner",
    organizationId: "life-planner",
    roles: ["owner"],
  },
  organizationId: "life-planner",
  permissions: new Set(
    [...permissions].filter(
      (permission) => permission !== AssetsAccess.qualify("asset:update"),
    ),
  ),
};
const renameActor: CurrentActor = { ...actor, permissions };

// The private origin relies on Cloudflare Access for authentication.
const protectIntake = (origin: string) =>
  HttpRouter.middleware<{ provides: CurrentActor }>()((next) =>
    Effect.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest;
      if (
        request.method !== "GET" &&
        request.method !== "HEAD" &&
        request.headers.origin !== origin
      )
        return HttpServerResponse.empty({ status: 403, headers: browserHeaders });
      const { route } = yield* HttpRouter.RouteContext;
      // KrakStack shares update access between rename and replacement.
      // Grant it only to the metadata endpoint; original files stay immutable.
      const canRename = route.method === "PATCH" && route.path === "/api/assets/:assetId";
      return yield* next.pipe(
        Effect.provideService(CurrentActor, canRename ? renameActor : actor),
        Effect.map(
          HttpServerResponse.setHeaders({
            ...browserHeaders,
            "cache-control": "private, no-store, no-transform",
          }),
        ),
      );
    }),
  ).layer;

const site = Schema.URLFromString.check(
  Schema.makeFilter((url) =>
    url.protocol === "https:" ||
    (url.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)),
  ),
).annotate({ identifier: "IntakeSiteUrl" });

export const intakeRoutes = (
  page: HttpServerResponse.HttpServerResponse,
  database: "DATABASE_URL" | "TEST_DATABASE_URL" = "DATABASE_URL",
) =>
  Layer.unwrap(
    Config.Boolean("ASSETS_ENABLED").pipe(
      Config.withDefault(false),
      Effect.flatMap((enabled) =>
        enabled
          ? Effect.gen(function* () {
              const url = yield* Config.schema(site, "SITE_URL");
              return Layer.mergeAll(
                HttpRouter.add("GET", assetsPath, page),
                Assets.apiLayer(),
                budgetIntakeRoutes,
              ).pipe(
                Layer.provide(protectIntake(url.origin)),
                // Build the runner outside the browser middleware's context.
                 HttpRouter.provideRequest(budgetImportWorkflowLayer.pipe(
                   Layer.provide(Budgets.baseLayer.pipe(Layer.provide(
                     database === "TEST_DATABASE_URL" ? DatabaseTest : DatabaseLive,
                   ))),
                   Layer.provideMerge(assetsRuntime(database)),
                 )),
              );
            })
          : Effect.succeed(
              HttpRouter.add(
                "GET",
                assetsPath,
                HttpServerResponse.text(
                  "Document intake is disabled. See the planner README to enable it.",
                  { status: 503, headers: browserHeaders },
                ),
              ),
            ),
      ),
    ),
  );
