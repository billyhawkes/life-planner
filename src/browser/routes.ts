import { Route } from "@effect/ui";
import { Schema } from "effect";
import { readOptions } from "@/services/workouts/helpers";
import type { PlannerFilters } from "@/services/planner/schema";
import { selectedDay } from "@/services/timeline/helpers";

const search = {
  day: Schema.optionalKey(Schema.String),
  week: Schema.optionalKey(Schema.String),
  month: Schema.optionalKey(Schema.String),
  search: Schema.optionalKey(Schema.String),
  activity: Schema.optionalKey(Schema.String),
  range: Schema.optionalKey(Schema.String),
  sort: Schema.optionalKey(Schema.String),
  metric: Schema.optionalKey(Schema.String),
};

export const PlannerRoute = Route.union({
  dashboard: Route.make("/", { search }),
  today: Route.make("/today", { search }),
  week: Route.make("/week", { search }),
  calendar: Route.make("/calendar", { search }),
  stats: Route.make("/stats", { search }),
  menu: Route.make("/menu", { search }),
});
export type PlannerRoute = typeof PlannerRoute.Type;

export const queryFiltersFor = (route: PlannerRoute): PlannerFilters => {
  const { week, month, search, activity, range, sort } = readOptions(
    route.search,
  );
  const view = route._tag;
  const scheduled = view === "today" || view === "week" || view === "calendar";
  return {
    view,
    day: view === "today" ? selectedDay(route.search.day) : "",
    week: view === "week" ? (week ?? "") : "",
    month: view === "calendar" ? month : "",
    search: scheduled || view === "dashboard" ? search : "",
    activity: view === "stats" ? activity : "",
    range: view === "stats" ? range : "",
    sort: scheduled ? sort : "",
  };
};
