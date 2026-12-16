import { AssetsClient } from "@krak-stack/registry/assets/client";
import { assetLibraryLayer } from "@krak-stack/registry/assets/commands";
import { Clock, Effect, Layer } from "effect";
import { FetchHttpClient } from "effect/http";
import { Router } from "effect/ui";
import { BrowserHost, BrowserRouter } from "effect/ui/html";
import { PlannerHttp } from "@/lib/api-client";
import { RenamePlannerAsset } from "@/services/assets/client";
import { ImportBudget, PreviewBudget } from "@/services/budgets/client";
import { defaultPlannerTimeZone } from "@/lib/planner-date";
import { PlannerNavigation, PlannerRoute } from "@/router";
import { isAssetsPath } from "@/routes/assets/route";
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
    // Keep Assets outside the instrumented router, but register it on a direct load.
    Layer.provide(BrowserRouter.layer({
      routes: isAssetsPath(window.location.pathname) ? PlannerRoute : PlannerNavigation,
    })),
    Layer.provide(PlannerClientLive),
    Layer.provide(
      Layer.mergeAll(
        RenamePlannerAsset.live.pipe(Layer.provideMerge(assetLibraryLayer)),
        healthArchiveUpload, ImportWorkoutAsset.live, ImportBudget.live, PreviewBudget.live,
      ).pipe(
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
