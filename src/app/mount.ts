import { AssetsClient } from "@krak-stack/registry/assets/client";
import { assetLibraryLayer } from "@krak-stack/registry/assets/commands";
import { Clock, Effect, Layer } from "effect";
import { FetchHttpClient } from "effect/http";
import { Router } from "effect/ui";
import { BrowserHost, BrowserRouter } from "effect/ui/html";
import { PlannerHttp } from "@/lib/api-client";
import { defaultPlannerTimeZone } from "@/lib/planner-date";
import { PlannerRoute } from "@/router";
import {
  healthArchiveUpload,
  ImportWorkoutAsset,
} from "@/services/workouts/client/import-form";
import { App } from "./app";
import { PlannerClientLive } from "./client";
import { readTheme } from "./theme";

export const mountPlanner = (devTools: Layer.Layer<never> = Layer.empty) => {
  const root = document.getElementById("planner-app");
  if (!root) return;

  BrowserHost.mount(
    App,
    Router.props(PlannerRoute).pipe(
      Effect.flatMap((props) =>
        Effect.map(Clock.currentTimeMillis, (now) => ({
          ...props,
          now,
          timeZone:
            document.documentElement.dataset.plannerTimeZone ??
            defaultPlannerTimeZone,
          theme: readTheme(window),
        })),
      ),
    ),
    root,
  ).pipe(
    Layer.provide(BrowserRouter.layer({ routes: PlannerRoute })),
    Layer.provide(PlannerClientLive),
    Layer.provide(
      Layer.mergeAll(assetLibraryLayer, healthArchiveUpload, ImportWorkoutAsset.live).pipe(
        Layer.provide(AssetsClient.layer({ baseUrl: window.location.origin })),
        Layer.provide(PlannerHttp.live),
        Layer.provide(FetchHttpClient.layer),
      ),
    ),
    Layer.provide(devTools),
    Layer.launch,
    Effect.runFork,
  );
};
