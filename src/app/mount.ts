import { BrowserHost, BrowserRouter } from "effect/ui/html";
import { Router } from "effect/ui";
import { Clock, Effect, Layer } from "effect";
import { defaultPlannerTimeZone } from "@/lib/planner-date";
import { App } from "./app";
import { PlannerRoute } from "@/router";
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
    Layer.provide(devTools),
    Layer.launch,
    Effect.runFork,
  );
};
