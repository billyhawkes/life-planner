import "./styles/tailwind.css";
import { Clock, Effect, Layer } from "effect";
import { Component, Router } from "effect/ui";
import { BrowserHost, BrowserRouter } from "effect/ui/html";
import { defaultPlannerTimeZone } from "@/lib/planner-date";
import { PlannerNavigation, PlannerRoute } from "@/router";
import { isAssetsPath } from "@/routes/assets/route";
import { App } from "./app";
import { browserServices } from "./client";
import { readTheme } from "@/lib/theme";

const mountPlanner = (devTools: Layer.Layer<never> = Layer.empty) => {
  const root = document.getElementById("planner-app");
  if (!root) return;

  BrowserHost.mount(
    Component.provide(App, browserServices(window.location.origin)),
    Effect.zipWith(Router.props(PlannerRoute), Clock.currentTimeMillis, (props, now) => ({
      ...props,
      now,
      timeZone: defaultPlannerTimeZone,
      theme: readTheme(window),
    })),
    root,
  ).pipe(
    // Keep Assets outside the instrumented router, but register it on a direct load.
    Layer.provide(BrowserRouter.layer({
      routes: isAssetsPath(window.location.pathname) ? PlannerRoute : PlannerNavigation,
    })),
    Layer.provide(devTools),
    Layer.launch,
    Effect.runFork,
  );
};

if (
  import.meta.env.DEV &&
  ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname) &&
  !isAssetsPath(window.location.pathname)
) {
  void import("@effect/ui-devtools").then(({ DevTools }) => {
    mountPlanner(
      DevTools.layer({
        server: "http://127.0.0.1:4774",
        position: "TopRight",
        exclude: ["Tick"],
        webMcp: false,
      }),
    );
  });
} else {
  mountPlanner();
}
