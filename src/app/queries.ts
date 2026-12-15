import { Effect, Schema } from "effect";
import { Command, Component, Query } from "effect/ui";
import type { PlannerRoute } from "@/router";
import { readOptions } from "@/services/workouts/helpers";
import { PlannerFilters, PlannerSnapshot } from "@/planner-snapshot";
import { PlannerHttp } from "@/lib/api-client";

export const queryFiltersFor = (
  route: PlannerRoute,
  today: string,
): PlannerFilters => {
  const { week, month, search, activity, range, sort } = readOptions(
    route.search,
    today,
  );
  const view = route._tag === "day" ? "today" : route._tag === "workouts" ? "stats" : route._tag;
  const scheduled = view === "today" || view === "week" || view === "calendar";
  return {
    view,
    day: route._tag === "day" ? (route.search.day ?? today) : "",
    week: view === "week" ? (week ?? "") : "",
    month: view === "calendar" ? month : "",
    search: scheduled || view === "dashboard" ? search : "",
    activity: view === "stats" ? activity : "",
    range: view === "stats" ? range : "",
    sort: scheduled ? sort : "",
    ...(route._tag === "project" && { projectId: route.params.id }),
  };
};

export class LoadPlanner extends Query.Service<LoadPlanner>()("LoadPlanner", {
  args: PlannerFilters.fields,
  success: PlannerSnapshot,
  error: Schema.String,
  staleTime: "30 seconds",
  refetchInterval: "30 seconds",
}) {
  static readonly live = this.toLayer(
    Effect.map(
      PlannerHttp,
      (http) => (query) =>
        http.planner
          .snapshot({ query })
          .pipe(Effect.mapError(() => "Could not load the planner.")),
    ),
  );
}

export const RetryPlanner = Command.make(
  "RetryPlanner",
  { args: PlannerFilters.fields },
  (filters) => LoadPlanner.invalidate(filters).pipe(Effect.as(Component.noop)),
);
