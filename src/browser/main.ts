import { BrowserHost, BrowserRouter } from "@effect/ui/html";
import { Router } from "@effect/ui";
import { Effect, Layer } from "effect";
import { App } from "./app";
import { LoadPlanner, MutatePlanner, plannerHttp } from "./data";
import { PlannerRoute } from "./routes";

declare const __PLANNER_DEV__: boolean;

const root = document.getElementById("planner-app");
if (root) {
  BrowserHost.mount(App, Router.props(PlannerRoute), root).pipe(
    Layer.provide(BrowserRouter.layer({ routes: PlannerRoute })),
    Layer.provide(
      Layer.merge(LoadPlanner.live, MutatePlanner.live).pipe(
        Layer.provide(plannerHttp),
      ),
    ),
    Layer.provide(
      __PLANNER_DEV__
        ? Layer.unwrap(
            Effect.promise(async () => {
              const { DevTools } = await import("@effect/ui-devtools");
              return DevTools.layer({
                position: "TopRight",
                exclude: ["Tick"],
                webMcp: false,
              });
            }),
          )
        : Layer.empty,
    ),
    Layer.launch,
    Effect.runFork,
  );
}
